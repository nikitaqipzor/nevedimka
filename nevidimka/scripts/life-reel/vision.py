"""Optional offline indexing for a director session. Uses only an installed DINOv2 checkout and weights."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import numpy as np


def index():
    import torch
    cache = Path(torch.hub.get_dir())
    source = cache / "facebookresearch_dinov2_main"
    weights = cache / "checkpoints/dinov2_vitl14_reg4_pretrain.pth"
    if not weights.is_file() or not (source / "dinov2/hub/backbones.py").is_file():
        raise RuntimeError("DINOv2 not installed locally")
    sys.path.insert(0, str(source))
    from dinov2.hub.backbones import dinov2_vitl14_reg
    model = dinov2_vitl14_reg(pretrained=False)
    model.load_state_dict(torch.load(weights, map_location="cpu", weights_only=True))
    gpu = torch.cuda.is_available()
    device = "cuda" if gpu else "cpu"
    model = model.eval().to(device)
    if gpu:
        model.half()
    cfg = json.loads(Path("plan.json").read_text(encoding="utf8"))
    mean = np.array([.485,.456,.406], dtype=np.float32)
    std = np.array([.229,.224,.225], dtype=np.float32)
    data = {}
    for i,fmt in enumerate(cfg["formats"]):
        if fmt not in {"mov","matroska"}:
            continue
        name = str(i)
        src = ["-protocol_whitelist","file","-f",fmt,"-i",name]
        meta = subprocess.check_output(["ffprobe","-v","error","-select_streams","v:0",
            "-show_entries","stream=width,height","-of","json",*src],timeout=10)
        size = json.loads(meta)["streams"][0]
        portrait = size["height"]>size["width"]
        w,h = (196,350) if portrait else (350,196)
        raw = subprocess.check_output(["ffmpeg","-nostdin","-v","error","-threads","2",*src,
            "-t","90","-an","-vf",f"fps=3,scale={w}:{h},format=rgb24","-f","rawvideo","pipe:1"],timeout=75)
        frames = np.frombuffer(raw,dtype=np.uint8).reshape(-1,h,w,3)
        if not len(frames):
            continue
        descriptors, centers, regions = [], [], []
        for k in range(0,len(frames),10):
            batch = (frames[k:k+10].astype(np.float32)/255-mean)/std
            inputs = torch.from_numpy(batch).permute(0,3,1,2).to(device)
            with torch.inference_mode():
                result = model.forward_features(inputs.half() if gpu else inputs)
                unit = torch.nn.functional.normalize
                cls = unit(result["x_norm_clstoken"].float(),dim=-1)
                patches = unit(result["x_norm_patchtokens"].float(),dim=-1)
                maps = (patches @ cls.unsqueeze(-1)).reshape(len(batch),h//14,w//14)
                # Keep the horizontal subject position, not just a label for the entire frame.
                affinity = (maps*14).softmax(dim=2).mean(dim=1)
                coord = (torch.arange(w//14,device=device)+.5)/(w//14)
                centers.extend((affinity @ coord).cpu().tolist())
                descriptors.extend(cls.cpu().numpy())
                if not portrait:
                    # Compare the actual 9:16 view, not only the whole horizontal frame.
                    tokens=patches.reshape(len(batch),h//14,w//14,-1)
                    width=round(h/14*9/16)
                    starts=np.linspace(0,w//14-width,7).round().astype(int)
                    local=torch.stack([tokens[:,:,a:a+width].mean(dim=(1,2)) for a in starts],dim=1)
                    regions.extend(unit(local,dim=-1).cpu().numpy())
        key = hashlib.sha256(Path(name).read_bytes()).hexdigest()
        data[key] = np.asarray(descriptors, dtype=np.float32)
        data[key+"_x"] = np.array(centers,dtype=np.float32)
        if regions:
            data[key+"_regions"] = np.asarray(regions,dtype=np.float16)
        print(i,len(frames),device,flush=True)
    np.savez_compressed("vision.npz", **data)


if __name__ == "__main__":
    index()

