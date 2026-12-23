import os, re, subprocess, sys, tempfile, wave
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from soundtrack import music

HERE = Path(__file__).resolve().parent

def run(*args):
    subprocess.run(args, check=True)

def ff(*args):
    run('ffmpeg','-loglevel','error','-y',*args)

def art(i):
    # Original dawn city, changing viewpoint and palette
    rng = np.random.default_rng(i)
    top, bottom = [('172142','fc8369'),('18536b','ffe098'),('552d55','fe9961')][i%3]
    colors = np.linspace(list(bytes.fromhex(top)),list(bytes.fromhex(bottom)),960)
    im = Image.fromarray(np.repeat(colors[:,None,:],540,1).astype('uint8'))
    d = ImageDraw.Draw(im)
    x,y = rng.integers(90,450),rng.integers(200,460)
    r = 50+i%4*35
    d.ellipse((x-r,y-r,x+r,y+r),'#ffe5af')
    for j,c in enumerate(['#865067','#413653','#141c35']):
        for a in range(-20,540,70):
            b = int(rng.integers(420,630))+j*90
            d.rectangle((a,b,a+70,960),c)
            for h in range(b+16,800,28):
                for k in range(a+8,a+60,16):
                    if rng.random()<.23:
                        d.rectangle((k,h,k+6,h+12),'#ffc486')
    d.polygon([(x,696),(-300,960),(850,960)],'#282841')
    for t in [10,24,54,120,243]:
        a=x+(270-x)*t/264
        d.line((a,696+t,a+(270-x)*t/600,696+t*1.44),'#ffbf87',max(1,t//18))
    im.save(f'{i}.jpg',quality=96)
    return Path.cwd()/f'{i}.jpg'

def render(story,files,target):
    story=' '.join(story.split())
    Path('story.txt').write_bytes(story.encode('utf8'))
    run('powershell','-NoProfile','-File',HERE/'voice.ps1')
    with wave.open('speech.wav') as w:
        duration=w.getnframes()/w.getframerate()+.35
    words=list(re.finditer(r'\S+',story))
    events=[tuple(map(int,l.split())) for l in Path('times.txt').read_text().splitlines()]
    cues=[]
    for m in words:
        hits=[ms for pos,ms in events if m.start()<=pos<m.end()]
        if hits:
            cues.append((hits[0],m.group()))
    if not cues:
        raise ValueError('Нет слов для озвучки')
    cuts=[0]
    with open('words.srt','w',encoding='utf8') as s:
        def stamp(ms):
            return f'00:{ms//60000:02}:{ms//1000%60:02},{ms%1000:03}'
        for i,(ms,word) in enumerate(cues):
            end=cues[i+1][0] if i+1<len(cues) else int(duration*1000)
            print(i+1,stamp(ms)+' --> '+stamp(end),word,'',sep='\n',file=s)
            if ms-cuts[-1]>=1600 and duration*1000-ms>750:
                cuts.append(ms)
    cuts.append(round(duration*1000))
    music(duration)
    with open('list.txt','w') as playlist:
        for i,(a,b) in enumerate(zip(cuts,cuts[1:])):
            path=files[i%len(files)] if files else art(i)
            frames=round(b*.025)-round(a*.025)
            vf='scale=540:960:force_original_aspect_ratio=increase,crop=540:960,setsar=1,fps=25'
            if path.suffix.lower() in ['.jpg','.jpeg','.png','.webp']:
                vf=vf.removesuffix(',fps=25')+f",scale=1080:1920,zoompan=z='1+on*0.0018':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d={frames}:s=540x960:fps=25"
            ff(*([] if 'zoompan' in vf else ['-stream_loop','-1']),'-i',path,'-an','-vf',vf,'-frames:v',str(frames),'-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p',f'{i}.mp4')
            print(f"file '{i}.mp4'",file=playlist)
    ff('-f','concat','-i','list.txt','-i','speech.wav','-i','music.wav',
       '-filter_complex','[1:a]loudnorm=I=-16:TP=-2:LRA=9[v];[v][2:a]amix=inputs=2:normalize=0,alimiter=limit=0.94[a]',
       '-map','0:v','-map','[a]','-vf',"subtitles=words.srt:force_style='FontName=Arial,FontSize=12,Bold=1,Alignment=10,Outline=0.6,Shadow=0'",
       '-c:v','libx264','-preset','veryfast','-crf','18','-c:a','aac','-ar','48000','-movflags','+faststart','result.mp4')
    print(len(words),len(cues),len(cuts)-1,duration)
    import shutil
    shutil.copyfile('result.mp4',target)

if __name__=='__main__':
    files=[]
    if '--demo' in sys.argv:
        story=(HERE/'demo.txt').read_text(encoding='utf-8-sig')
        target=Path(sys.argv[2]).resolve()
    else:
        from tkinter import Tk, filedialog as dialog
        Tk().withdraw()
        notes=dialog.askopenfilenames(title='Записи дневника UTF-8',filetypes=[('Дневник','*.txt')])
        if not notes: sys.exit()
        story='\n'.join(Path(p).read_text(encoding='utf-8-sig').strip() for p in notes)
        files=list(map(Path,dialog.askopenfilenames(title='Фото и видео',filetypes=[('Кадры','*.jpg *.jpeg *.png *.webp *.mp4 *.mov *.mkv')])))
        if not files: sys.exit()
        target=dialog.asksaveasfilename(defaultextension='.mp4',filetypes=[('Reels','*.mp4')])
        if not target: sys.exit()
    with tempfile.TemporaryDirectory() as tmp:
        old=os.getcwd()
        try:
            os.chdir(tmp)
            render(story,files,target)
        finally:
            os.chdir(old)
    if files: os.startfile(target)




