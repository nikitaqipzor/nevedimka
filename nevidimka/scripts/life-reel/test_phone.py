import unittest
from unittest.mock import patch

from phone import plan_scenes
from timing import timing


class TestPhone(unittest.TestCase):
    def test_full_stop_beats_a_mid_clause_cut(self):
        words="Город спит. Сварил себе кофе. Вышел во двор. Дождь закончился.".split()
        scenes,_=plan_scenes(words,[0,.6,1.6,2.1,2.65,3.5,4.1,4.6,5.4,6],6.9,[6]*4)
        self.assertEqual(len(scenes),4)
        self.assertTrue(all(s["text"].endswith(".") for s in scenes))

    def test_no_replay_when_longer_shot_is_free(self):
        words=["шаг."]*8
        scenes,repeats=plan_scenes(words,[0,1,2,3,4,5,6,7],7.72,[1.1,9])
        self.assertFalse(repeats)
        self.assertEqual([s["shot"] for s in scenes].count(0),1)

    def test_cuts_on_sentence_and_keeps_order(self):
        words = "Первый день. Вышел на пробежку.".split()
        scenes, repeated = plan_scenes(words,[0,1,2,3,4],5,[6,5])
        self.assertEqual([s["shot"] for s in scenes],[0,1])
        self.assertEqual(scenes[0]["text"],"Первый день.")
        self.assertFalse(repeated)

    def test_short_clip_can_repeat(self):
        words = ["шаг"]*25
        scenes, repeated = plan_scenes(words,[i*.4 for i in range(25)],10,[2])
        self.assertTrue(repeated)
        self.assertEqual(" ".join(s["text"] for s in scenes)," ".join(words))

    def test_long_pause_needs_longer_clip(self):
        with self.assertRaisesRegex(ValueError, "short"):
            plan_scenes(["тихо","вокруг"],[0,6],8,[2,3])

    def test_long_narration_has_bounded_shots(self):
        scenes, repeated = plan_scenes(["слово"]*200,[i*.44 for i in range(200)],88,[7]*15)
        self.assertLessEqual(len(scenes),32)
        self.assertEqual([s["shot"] for s in scenes[:15]],list(range(15)))
        self.assertEqual(sum(len(s["text"].split()) for s in scenes),200)

    def test_approved_words_reuse_recording(self):
        with patch("timing.duration",return_value=3), patch("timing.recognize") as decode:
            times, seconds = timing("Привет, мир!", True, "", [("привет",.3,1),("мир",1.2,2)])
            decode.assert_not_called()
            self.assertEqual(times,[.3,1.2])
            self.assertEqual(seconds,3)


if __name__=="__main__":
    unittest.main()

