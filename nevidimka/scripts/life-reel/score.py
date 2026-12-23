"""Original, offline electric-piano cue with a moving pulse and dialogue breaks."""
import wave
import numpy as np


def closing_break(seconds, last_start):
    """Let the last short line land in a gap without muting a long final scene."""
    if last_start <= 0 or not .55 <= seconds-last_start <= 3.5:
        return ()
    return ((last_start-.14, seconds),)


def score(seconds, destination="music", breaks=(), reveal=0, accents=()):
    rate = 44100
    count = round(rate*seconds)
    buf = np.zeros(count)
    random = np.random.default_rng(180)
    # Fit complete bars to the take around 103 BPM.
    bars = max(1, round(seconds*103/240))
    beat = seconds/(bars*4)
    chords = [(38,57,60,64,65),(34,53,57,60,62),(41,57,60,64,67),(36,55,60,62,64),
              (38,53,57,60,64),(34,53,57,60,62),(36,55,60,62,64),(41,53,57,60,67)]
    def put(start,duration,synth):
        a=int(start*rate)
        b=min(count,a+int(rate*duration))
        if a>=b: return
        t=np.arange(b-a)/rate
        buf[a:b]+=synth(t)*np.minimum(1,t*380)*np.minimum(1,(len(t)-np.arange(len(t)))/700)
    def note(start,key,gain,life,dull=False):
        hz=440*2**((key-69)/12)
        def osc(t):
            p=np.pi*2*hz*t
            body=np.sin(p+.002*np.sin(26*t)+(.25 if dull else 1.1)*np.exp(-9*t)*np.sin(2*p))
            bell=.13*np.exp(-4*t)*np.sin(3.006*p)
            return gain*(body+bell)*np.exp(-3.7*t/life)*np.minimum(1,t*(45 if dull else 240))
        put(start,life*1.4,osc)
    motif=[4,2,3,1,3,2,4,3]
    for bar in range(bars):
        section = int(bar*20/bars)
        start=bar*4*beat
        root,*keys=chords[bar%len(chords)]
        for j,key in enumerate(keys):
            note(start+j*.028,key,.088,3.2,True)
        note(start+.02,root,.2,3.8,True)
        if bar%2==0 or 3<=section<=12:
            for pos,d in zip([.5,2.0,3.45],[motif[bar%8],2,3]):
                note(start+pos*beat,keys[d-1]+12,.086 if pos==.5 else .054,1.45)
        if 2<=section<18:
            for k in range(8):
                ts=start+beat*(k/2+(.033 if k%2 else 0))
                if k in ((0,3,5) if 9<=section<=15 else (0,5)):
                    put(ts,.4,lambda t:.39*np.sin(2*np.pi*51*t+14*(1-np.exp(-33*t)))*np.exp(-13*t))
                if k in (2,6):
                    put(ts,.2,lambda t:(random.standard_normal(len(t))*.13+.14*np.sin(2*np.pi*184*t))*np.exp(-29*t))
                if k%2:
                    put(ts,.13,lambda t:np.diff(random.standard_normal(len(t)+1))*.035*np.exp(-48*t))
    # Orchestrate the actual edit points. Accents stay in the current harmony.
    last = -1.
    for i, at in enumerate(accents):
        if at < .25 or at-last < .54 or at >= seconds-.45:
            continue
        last = at
        bar = int(at/(beat*4))
        chord = chords[bar % len(chords)]
        note(at, chord[1+motif[i%8]%4]+12, .092 if i%3 else .13, .83)
        if i%3 == 0:
            put(at,.28,lambda t:.27*np.sin(2*np.pi*62*t+9*(1-np.exp(-50*t)))*np.exp(-18*t))
        else:
            put(at,.085,lambda t:random.standard_normal(len(t))*.078*np.exp(-74*t))
    # Short reflections, then a soft filtered wash at the change of location.
    for lag,g in zip([.084,.173,.293,.421],[.12,.09,.055,.033]):
        n=int(rate*lag)
        buf[n:]+=buf[:-n]*g
    time=np.arange(count)/rate
    if reveal>1:
        noise=random.standard_normal(count)
        swell=np.convolve(noise,np.ones(72)/72,"same")*np.exp(-((time-reveal)/2.05)**2)
        buf+=swell*.82
    for a,b in breaks:
        buf*=1-.85*np.minimum(1,np.clip((time-a+.28)/.28,0,1))*np.clip((b+.34-time)/.34,0,1)
    buf*=np.clip((seconds-time)/1.6,0,1)*np.minimum(1,time*33)
    # Short opposed room reflections open up the bed without moving the narration.
    # Their sum is zero, so a phone downmix keeps the original pulse.
    side=np.zeros_like(buf)
    for lag,level in ((.018,.115),(.053,-.093),(.106,.075)):
        n=round(lag*rate)
        side[n:]+=buf[:-n]*level
    side*=np.minimum(1,(seconds-time)*4)
    stereo=np.column_stack([buf+side,buf-side])
    with wave.open(destination,"wb") as out:
        out.setparams((2,2,rate,0,"NONE",""))
        out.writeframes((np.tanh(stereo)*26000).astype("<i2").tobytes())

