import unittest
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import patch
import wave
import numpy as np
from director import choose_crop, select_takes, match_tagged, musical_cut
from montage import shots
from neural_voice import phrase
from score import closing_break, score


class DirectorTest(unittest.TestCase):
    @patch.dict("sys.modules",piper_tts=SimpleNamespace(SynthesisConfig=dict))
    def test_phoneme_durations_follow_encoded_word_boundaries(self):
        voice = SimpleNamespace(
            config=SimpleNamespace(sample_rate=1000),
            phonemize=lambda text: [list("a be")],
            phonemes_to_ids=lambda phones: [1]+[0,1]*len(phones)+[2],
            phoneme_ids_to_audio=lambda *a,**kw: (np.ones(100), np.full(10,10)))
        _, starts, rate = phrase(voice,"а бе")
        self.assertEqual(rate,1000)
        self.assertEqual(starts.tolist(),[0,50])
        voice.phoneme_ids_to_audio = lambda *a,**kw: (np.ones(100),None)
        with self.assertRaisesRegex(ValueError,"durations"):
            phrase(voice,"а бе")

    def test_action_and_context_choose_tagged_sources(self):
        scenes = [{"text":"Сварил кофе."},{"text":"И мы пробежали."},
                  {"text":"Она показала мне.", "intent":["sunset","sea"]}]
        tags = [["running","pair"],["sea","sunset"],["cup","coffee"],["coffee","brew"]]
        self.assertEqual(match_tagged(scenes,tags,[2]*3,[5]*4),[3,0,1])

    def test_second_coffee_scene_has_fresh_footage(self):
        scenes = [{"text":"Выпил кофе."}]*2
        self.assertEqual(match_tagged(scenes,[["coffee"],["coffee"]],[2]*2,[2,3]),[0,1])

    def test_nearby_beat_does_not_move_distant_words(self):
        self.assertEqual(musical_cut(2.06,.5,25),50)
        self.assertEqual(musical_cut(2.12,.5,25),53)
        self.assertEqual(musical_cut(2.06,None,25),52)
        sequence = list(shots([{"text":"a","shot":1},{"text":"b","shot":0}],
                              [0,2.06],4,.5))
        self.assertEqual(sequence,[(1,50),(0,50)])

    def test_short_final_line_only(self):
        self.assertEqual(closing_break(25,0),())
        self.assertEqual(closing_break(25,15),())
        self.assertEqual(closing_break(25,23),((22.86,25),))

    def test_stereo_music_follows_end_of_narration(self):
        destination = BytesIO()
        score(12.5,destination,breaks=closing_break(12.5,11))
        destination.seek(0)
        with wave.open(destination,"rb") as track:
            self.assertEqual(track.getnchannels(),2)
            rate = track.getframerate()
            self.assertEqual(track.getnframes(),int(rate*12.5))
            audio = np.frombuffer(track.readframes(track.getnframes()),"<i2").reshape(-1,2)
        self.assertGreater(np.std(audio[:,0]-audio[:,1]),10)
        self.assertLess(audio[-rate:].std(),audio[rate:rate*9].std()*.3)

    def test_new_angle_when_previous_crop_is_identical(self):
        vectors=np.repeat(np.eye(7)[None],4,axis=0)
        first,cell,_=choose_crop(vectors,0,1,.5,[])
        other,_,_=choose_crop(vectors,0,1,.5,[(first,cell)])
        self.assertEqual(first,.5)
        self.assertGreaterEqual(abs(first-other),.30)

    def plan(self,length,frames,scenes=None):
        samples = np.random.default_rng(4).normal(100,20,(round(2*length),72,128)).astype("float32")
        with patch("director.samples",return_value=samples):
            return select_takes(scenes or [{} for _ in frames],[(0,n) for n in frames],["mov"],[length],25)

    def test_disjoint_even_when_high_scores_are_near_end(self):
        edits=self.plan(9,[50,75,75])
        for a,b in zip(edits,edits[1:]):
            self.assertLessEqual(a["end"],b["start"]+1e-5)
        self.assertLessEqual(edits[-1]["end"],9.0001)

    def test_manual_range_reserved(self):
        edits=self.plan(8,[50,50],[{},{"start":0,"end":2,"focus":.23}])
        self.assertGreaterEqual(edits[0]["start"],2)
        self.assertEqual(edits[1]["focus"],.23)

    def test_exhaustion_reported(self):
        edits=self.plan(2.8,[50,50])
        self.assertGreater(edits[1]["overlap"],1)

    def test_still_no_decoder(self):
        with patch("director.samples",side_effect=AssertionError):
            edits=select_takes([{}],[(0,50)],["jpeg_pipe"],[0],25)
            self.assertEqual(edits[0]["focus"],.5)

