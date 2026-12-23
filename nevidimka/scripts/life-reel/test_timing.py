import unittest
from unittest.mock import patch

from montage import shots
from timing import align, interpolate, timing


class TestNarration(unittest.TestCase):
    def test_unavailable_synthesis_has_actionable_error(self):
        with patch("timing.Path.write_bytes"), patch("timing.subprocess.run",side_effect=OSError):
            with self.assertRaisesRegex(ValueError, "synth"):
                timing("Тест",False,"Pavel")

    def test_recognition_gap_does_not_change_script(self):
        times = align(["Я", "не", "бежал."], [("я", .1, .3), ("бежал", .7, 1)], 1.2)
        self.assertAlmostEqual(times[1], .4)
        self.assertEqual(len(times), 3)

    def test_wrong_track(self):
        with self.assertRaisesRegex(ValueError, "voice-mismatch"):
            align(["День", "первый."], [("другая", 0, .3), ("речь", .4, .6)], 1)

    def test_silent_track(self):
        with self.assertRaises(ValueError):
            interpolate(["раз"], {}, 1)

    def test_cuts_at_first_word(self):
        scenes = [{"text":"Я вышел.", "shot":1}, {"text":"Завтра.", "shot":0}]
        self.assertEqual(list(shots(scenes,[.1,.6,1.6],3)),[(1,40),(0,35)])


if __name__ == "__main__":
    unittest.main()
