"""Heal amounts: the raw "20|300" is 20% + 300 (S0016 on wiki.biligame.com/whmx: 恢复攻击力20%+300的生命值)."""
import json
import re
import unittest
from pathlib import Path

from build_web_data import show_heal_amounts

DATA = Path(__file__).resolve().parent.parent / "public" / "data.json"


class HealAmountTest(unittest.TestCase):
    def test_cn_like_the_game_vi_flat_part_first(self):
        node = {"desc_cn": "恢复攻击力<b>20|300</b>的生命值", "desc_vi": "bằng <b>10|200/15|400</b> Tấn Công",
                "raw": "20|300", "list": [{"prev_desc_cn": "10|400"}]}
        show_heal_amounts(node)
        self.assertEqual(node, {"desc_cn": "恢复攻击力<b>20%+300</b>的生命值",
                                "desc_vi": "bằng <b>200/400 + 10%/15%</b> Tấn Công",
                                "raw": "20|300", "list": [{"prev_desc_cn": "10%+400"}]})

    def test_vi_part_that_never_changes_is_shown_once(self):
        node = {"desc_vi": "5|100/5|200/5|300 Máu tối đa"}
        show_heal_amounts(node)
        self.assertEqual(node["desc_vi"], "100/200/300 + 5% Máu tối đa")

    def test_no_raw_pipe_left_in_published_descriptions(self):
        bad = []

        def walk(node, path):
            if isinstance(node, dict):
                for key, value in node.items():
                    if isinstance(value, str) and re.search(r"desc_(cn|vi)$", key) and re.search(r"\d\|\d", value):
                        bad.append(f"{path}/{key}")
                    walk(value, f"{path}/{key}")
            elif isinstance(node, list):
                for i, value in enumerate(node):
                    walk(value, f"{path}/{i}")
        walk(json.loads(DATA.read_text(encoding="utf-8")), "")
        self.assertEqual(bad, [])


if __name__ == "__main__":
    unittest.main()
