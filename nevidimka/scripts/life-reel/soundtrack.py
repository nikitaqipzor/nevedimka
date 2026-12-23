"""Original instrumental bed in D minor. Write one bar at a time."""
import wave

import numpy as np


def music(seconds):
    rate = 44100
    beat = 60/96
    bar = int(4*beat*rate)
    count = int(seconds*rate)
    rng = np.random.default_rng(180)
    # Dm9, Bbmaj7, Fmaj7, Cadd9
    chords = [(38,53,57,60,64), (34,53,57,62,65),
              (41,52,57,60,65), (36,52,55,60,62)]

    with wave.open("music.wav","wb") as out:
        out.setparams((1,2,rate,0,"NONE",""))
        for i,start in enumerate(range(0,count,bar)):
            t = np.arange(min(bar,count-start))/rate
            buf = np.zeros_like(t)
            chord = chords[i%4]
            for j,note in enumerate(chord):
                phase = 2*np.pi*440*2**((note-69)/12)*t
                env = np.minimum(1,t*10)*np.minimum(1,(4*beat-t)*5)
                buf += env*np.sin(phase)*(.32 if j==0 else .075)
                if j:
                    buf += env*np.sin(phase*1.003)*.04
            for k,degree in enumerate([(1,3,4,2),(2,4,3,2),(3,1,2,4),(2,3,1,4)][i%4]):
                delay = (k + (.5 if k%2 else 0))*beat
                dt = np.maximum(0,t-delay)
                phase = 2*np.pi*440*2**((chord[degree]+12-69)/12)*dt
                buf += .28*(np.sin(phase)+.16*np.sin(phase*2))*np.exp(-4.5*dt)*np.minimum(1,dt*110)
            if 2 <= i and start < count-2*bar:
                for k in range(8):
                    dt = np.maximum(0,t-k*beat/2)
                    env = np.minimum(1,dt*500)
                    if k in (0,3,4):
                        buf += .64*np.sin(315*dt+11*(1-np.exp(-40*dt)))*np.exp(-14*dt)*env
                    if k%2 or k in (2,6):
                        noise = rng.standard_normal(len(dt))
                        buf += (.105 if k%2==0 else .045)*noise*np.exp(-32*dt)*env
            fade = np.minimum(1,(len(t)-np.arange(len(t)))/(.03*rate))
            fade *= np.minimum(1,(count-start-np.arange(len(t)))/(1.4*rate))
            out.writeframes((buf*fade*7800).clip(-32767,32767).astype("<i2").tobytes())
