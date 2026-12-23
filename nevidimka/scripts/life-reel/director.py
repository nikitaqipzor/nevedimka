"""Sequence-level choice of non-overlapping source windows, with optional offline vision descriptors."""
from collections import defaultdict
import hashlib
import re
from pathlib import Path
import numpy as np
from quality import samples


def match_tagged(scenes, tags, spans, lengths):
    """Rank annotated stock clips by subject, action, context and available seconds."""
    cues = {
        "rain": ("лив", "лил", "дожд", "зонт"), "city": ("утра", "город", "окном"),
        "coffee": ("коф", "чаш", "круж", "выпил"), "brew": ("сварил",),
        "running": ("бег", "беж", "пробеж", "задых"), "feet": ("пробеж", "шаг"),
        "pair": ("мы", "обнял"), "sister": ("сестр", "она", "ее"),
        "sea": ("мор", "волны", "берег", "пляж"), "walking": ("пешком", "шли", "идти"),
        "quiet": ("молчал", "промолчал", "остановил"), "exit": ("выход", "вышел")
    }
    if len(scenes) != len(spans) or len(tags) != len(lengths) or not tags:
        raise ValueError("media")
    free = list(lengths)
    picks = []
    last = set()
    for scene, span in zip(scenes, spans):
        words = re.findall(r"\w+",scene["text"].lower().replace("ё","е"))
        literal = {k for k,roots in cues.items() if any(w.startswith(roots) for w in words)}
        intent = set(scene.get("intent", ()))
        def rank(k):
            visual = set(tags[k])
            match = 3*len(visual & literal) + 4*len(visual & intent)
            variety = -2.5*(k in picks[-2:]) - .45*picks.count(k)
            carry = .7*len(last & visual) if not (literal or intent) else 0
            return (free[k]+.001 >= span, lengths[k]+.001 >= span, match+variety+carry)
        chosen = max(range(len(tags)), key=rank)
        picks.append(chosen)
        free[chosen] -= span
        last = set(tags[chosen])
    return picks


def musical_cut(at, beat, fps):
    """Stay on the first spoken word, within at most 90 ms of its onset."""
    if beat:
        half = beat/2
        snapped = round(at/half)*half
        if abs(snapped-at) <= .09:
            return round(snapped*fps)
    return round(at*fps)


def measure(name,fmt,vision):
    frames = samples(name,fmt)
    if not len(frames):
        return np.zeros(1), np.full(1,.5), np.full(1,103.), None, None
    detail = abs(np.diff(frames,axis=2))
    motion = abs(np.diff(frames,axis=0,prepend=frames[:1]))
    movement = motion.mean(axis=(1,2))
    spread = frames.std(axis=(1,2))
    exposure = frames.mean(axis=(1,2))
    scores = (np.minimum(1,detail.mean(axis=(1,2))/8) +
              np.minimum(1,movement/15) - np.clip((movement-48)/60,0,1) -
              3*(spread<9) - 2*(exposure<15) - 1.5*(exposure>233))
    weights = (detail.mean(axis=1)+.28*motion[:,:,:-1].mean(axis=1))
    centers = (weights @ np.linspace(0,1,weights.shape[1]))/np.maximum(weights.sum(axis=1),1)
    embedding = regions = None
    if vision is not None:
        with open(name,"rb") as handle:
            key = hashlib.file_digest(handle,"sha256").hexdigest() if hasattr(hashlib,"file_digest") else hashlib.sha256(handle.read()).hexdigest()
        if key in vision and key+"_x" in vision:
            embedding = vision[key]
            if key+"_regions" in vision:
                regions=vision[key+"_regions"].astype(np.float32)
            x = vision[key+"_x"]
            centers = .2*centers+.8*np.interp(np.arange(len(centers))*.5+.25,
                                               (np.arange(len(x))+.5)/3,x)
    return scores, centers, exposure, embedding, regions


def choose_crop(regions, start, span, center, history):
    """Reward motion inside the crop and separate previously seen angles."""
    lo=min(int(start*3),len(regions)-1)
    cells=regions[lo:max(lo+1,round((start+span)*3))]
    descriptors=cells.mean(axis=0)
    norms=np.linalg.norm(descriptors,axis=1)
    unit=descriptors/np.maximum(1e-6,norms[:,None])
    positions=np.linspace(0.,1.,len(unit))
    scores=np.clip((1-norms)*5,0,.42)-abs(positions-center)*.75
    for old_pos,old in history:
        scores-=np.clip((unit@old-.68)*2,0,.7)
        scores-=np.clip(.38-abs(positions-old_pos),0,.38)
    pos=int(scores.argmax())
    return float(positions[pos]),unit[pos],float(scores[pos])


def select_takes(scenes,clips,formats,lengths,fps):
    """Reserve manual shots before auto selection. Keep enough footage for later cuts."""
    used=defaultdict(list)
    left=defaultdict(float)
    count=defaultdict(int)
    for i,(shot,n) in enumerate(clips):
        scene=scenes[i]
        if "start" in scene or "end" in scene:
            start=scene.get("start",0)
            used[shot].append((start,min(lengths[shot],scene.get("end",lengths[shot]),start+n/fps)))
        else:
            left[shot]+=n/fps
            count[shot]+=1
    index={}
    selected=[]
    history=[]
    angles=defaultdict(list)
    vision=np.load("vision.npz",allow_pickle=False) if Path("vision.npz").is_file() else None
    try:
        for i,(shot,n) in enumerate(clips):
            scene=scenes[i]
            span=n/fps
            length=lengths[shot]
            if formats[shot].endswith("_pipe") or "start" in scene or "end" in scene:
                start=scene.get("start",0)
                selected.append(dict(start=start,end=start+span,focus=scene.get("focus",.5),overlap=0))
                continue
            if shot not in index:
                index[shot]=measure(str(shot),formats[shot],vision)
            scores,x,exposure,emb,regions=index[shot]
            left[shot]-=span
            count[shot]-=1
            limit=max(0,length-span)
            last=max((b for a,b in used[shot]),default=0)
            # A cut that consumes a later shot's time is only allowed when the asset is exhausted.
            high=limit-left[shot]
            candidates={0.,limit,min(last,limit),max(0,high)}
            candidates.update(np.arange(0,limit,.2).tolist())
            for a,b in used[shot]:
                candidates.update([min(limit,b),max(0,min(limit,a-span))])
            if high>=last-1e-6:
                candidates={t for t in candidates if last-1e-6<=t<=high+1e-6}
            best=None
            for t in sorted(candidates):
                end=t+span
                overlap=sum(max(0,min(b,end)-max(a,t)) for a,b in used[shot])
                lo=min(int(t*2),len(scores)-1)
                hi=max(lo+1,round(end*2))
                focus=float(np.clip(np.median(x[lo:hi])*1.4-.2,.06,.94))
                value=float(scores[lo:hi].mean())-.35*float(np.std(x[lo:hi]))
                if high>=last:
                    target=last+(high-last)/(count[shot]+2)
                    value-=.19*abs(t-target)/max(.25,high-last)
                signature=region=None
                if emb is not None:
                    p=min(int(t*3),len(emb)-1)
                    signature=emb[p:max(p+1,round(end*3))].mean(axis=0)
                    signature/=max(1e-6,np.linalg.norm(signature))
                    similar=max((float(h@signature) for h in history),default=0)
                    value-=2.8*max(0,similar-.68)
                if regions is not None and "focus" not in scene:
                    focus,region,gain=choose_crop(regions,t,span,focus,angles[shot])
                    value+=gain*.5
                rank=(-round(overlap,6),value)
                if best is None or rank>best[0]:
                    best=(rank,t,focus,overlap,signature,float(exposure[lo:hi].mean()),region)
            _,start,focus,overlap,signature,light,region=best
            used[shot].append((start,start+span))
            if signature is not None:
                history.append(signature)
            if region is not None:
                angles[shot].append((focus,region))
            selected.append(dict(start=round(float(start),5),end=round(float(start+span),5),
                                 focus=scene.get("focus",round(focus,4)),overlap=round(float(overlap),5),
                                 luma=round(light,1),vision=signature is not None))
        return selected
    finally:
        if vision is not None:
            vision.close()

