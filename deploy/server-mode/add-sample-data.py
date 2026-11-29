#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""给工作台塞一份示例数据（只填「空」的集合，已有数据一律不动，可重复跑）。

用法：python3 add-sample-data.py /var/lib/gongzuotai/data.json
"""
import json
import os
import sys
import time
from datetime import date, timedelta

COLLECTIONS = [
    'dayPlans', 'todos', 'memos',
    'contents', 'publishStats', 'accounts',
    'projects', 'tasks', 'devLogs',
    'clients', 'sessions',
    'fitnessPlan', 'workouts', 'bodyMetrics',
    'meals', 'foodLibrary',
    'games', 'playLogs', 'leisure',
]

STAMP = str(int(time.time() * 1000))


def sid(col, n):
    return f"sample-{col}-{n}-{STAMP}"


def load(path):
    if not os.path.exists(path):
        return {"version": 1}
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def main():
    path = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else "data.json"
    data = load(path)
    today = date.today().isoformat()
    tmr = (date.today() + timedelta(days=1)).isoformat()
    nxt = (date.today() + timedelta(days=3)).isoformat()

    if "settings" not in data or not isinstance(data["settings"], dict):
        data["settings"] = {}
    data["settings"].setdefault("theme", "dark")
    data["settings"].setdefault("themeChoiceMigrated", True)
    for c in COLLECTIONS:
        if not isinstance(data.get(c), list):
            data[c] = []

    filled = []

    def put(col, items):
        if data[col]:
            return 0
        data[col] = items
        filled.append(col)
        return len(items)

    # ---- 今日计划（没有今天的计划才加） ----
    if not any(p.get("date") == today for p in data["dayPlans"]):
        data["dayPlans"].append({
            "id": sid("dayPlans", 1), "date": today,
            "slots": {
                "morning": [
                    {"id": sid("plan", 1), "title": "晨跑 3 公里", "time": "07:00", "note": "绕小区两圈", "done": True},
                    {"id": sid("plan", 2), "title": "复盘昨天的工作台", "time": "08:30", "note": "", "done": False},
                ],
                "afternoon": [
                    {"id": sid("plan", 3), "title": "写周报", "time": "10:00", "note": "给老师/组长的那份", "done": False},
                ],
                "evening": [
                    {"id": sid("plan", 4), "title": "背 30 个单词", "time": "14:00", "note": "扇贝打卡", "done": False},
                ],
                "night": [
                    {"id": sid("plan", 5), "title": "收拾桌面 + 看一集剧", "time": "21:00", "note": "", "done": False},
                ],
            },
            "review": "今天整体不错，上午效率高，下午有点走神。",
        })
        filled.append("dayPlans")

    # ---- 待办 ----
    put("todos", [
        {"id": sid("todos", 1), "title": "给大肥鱼做体检", "note": "预约宠物医院", "due": tmr, "priority": "high", "done": False, "doneAt": None},
        {"id": sid("todos", 2), "title": "买牛奶和鸡蛋", "note": "", "due": tmr, "priority": "mid", "done": False, "doneAt": None},
        {"id": sid("todos", 3), "title": "整理云服务器账单", "note": "看这个月扣了多少钱", "due": nxt, "priority": "low", "done": False, "doneAt": None},
    ])

    # ---- 备忘 ----
    put("memos", [
        {"id": sid("memos", 1), "text": "大肥鱼的动画素材还有 90 多段没用", "done": False, "doneAt": None},
        {"id": sid("memos", 2), "text": "下次改密码记得用字母开头", "done": False, "doneAt": None},
        {"id": sid("memos", 3), "text": "周末想吃火锅", "done": False, "doneAt": None},
    ])

    # ---- 自媒体：选题 / 发布数据 / 账号 ----
    put("contents", [
        {"id": sid("contents", 1), "title": "我的工作台 App 是怎么搭起来的", "platforms": ["B站", "小红书"], "status": "idea", "planDate": nxt, "desc": "从零到部署阿里云，踩坑合集", "script": ""},
        {"id": sid("contents", 2), "title": "桌面宠物养成记录", "platforms": ["抖音"], "status": "script", "planDate": "", "desc": "大肥鱼能吃饭能跳舞", "script": "开头：右键它试试 → 中间：吃西瓜 → 结尾：一起加油"},
        {"id": sid("contents", 3), "title": "大学生怎么管自己的一天", "platforms": ["公众号"], "status": "published", "planDate": "", "desc": "", "script": "", "link": "https://example.com/1"},
    ])
    put("publishStats", [
        {"id": sid("publishStats", 1), "date": today, "title": "桌面宠物养成记录", "platform": "抖音", "views": 2300, "likes": 180, "fans": 12, "note": ""},
        {"id": sid("publishStats", 2), "date": today, "title": "我的工作台 App", "platform": "B站", "views": 850, "likes": 60, "fans": 5, "note": "完播率不错"},
    ])
    put("accounts", [
        {"id": sid("accounts", 1), "platform": "抖音", "name": "大肥鱼和小鱼丸", "fans": 1024},
        {"id": sid("accounts", 2), "platform": "B站", "name": "才浅的工作台", "fans": 320},
    ])

    # ---- 开发：项目 / 任务 / 日志 ----
    put("projects", [
        {"id": sid("projects", 1), "name": "工作台", "status": "active", "path": "D:\\桌面文件\\工作台文件", "startDate": "2026-11-15", "dueDate": "", "desc": "个人工作生活 App，已部署阿里云", "archived": False},
        {"id": sid("projects", 2), "name": "大肥鱼桌宠", "status": "active", "path": "", "startDate": "2026-11-26", "dueDate": "", "desc": "给工作台配的桌宠", "archived": False},
    ])
    put("tasks", [
        {"id": sid("tasks", 1), "title": "给每个模块加示例数据", "status": "done", "priority": "mid", "dueDate": today, "note": "", "projectId": sid("projects", 1), "order": 1},
        {"id": sid("tasks", 2), "title": "考虑多用户方案", "status": "todo", "priority": "low", "dueDate": nxt, "note": "先不急", "projectId": sid("projects", 1), "order": 2},
        {"id": sid("tasks", 3), "title": "桌宠加「哼歌」动作", "status": "doing", "priority": "mid", "dueDate": "", "note": "素材源里有", "projectId": sid("projects", 2), "order": 3},
    ])
    put("devLogs", [
        {"id": sid("devLogs", 1), "projectId": sid("projects", 1), "date": today, "done": "部署了登录功能", "blocker": ""},
        {"id": sid("devLogs", 2), "projectId": sid("projects", 2), "date": today, "done": "右键菜单动作", "blocker": "哼歌片段还没拷"},
    ])

    # ---- 咨询：客户 / 记录 ----
    put("clients", [
        {"id": sid("clients", 1), "name": "王同学", "source": "朋友介绍", "contact": "微信 wang-xx", "industry": "大学生", "startDate": "2026-11-10", "nextFollowUp": tmr, "nextFollowUpNote": "问问简历改得怎么样", "note": "想转计算机方向", "archived": False},
        {"id": sid("clients", 2), "name": "李姐", "source": "社群", "contact": "", "industry": "自由职业", "startDate": "2026-11-20", "nextFollowUp": "", "nextFollowUpNote": "", "note": "对时间管理感兴趣", "archived": False},
    ])
    put("sessions", [
        {"id": sid("sessions", 1), "clientId": sid("clients", 1), "date": "2026-11-22", "duration": 40, "topic": "职业方向梳理", "fee": "", "note": "建议先补一门编程课"},
        {"id": sid("sessions", 2), "clientId": sid("clients", 2), "date": "2026-11-25", "duration": 30, "topic": "日程安排", "fee": "", "note": ""},
    ])

    # ---- 健身：计划 / 记录 / 身体数据 ----
    put("fitnessPlan", [
        {"id": sid("fitnessPlan", 1), "weekday": 0, "name": "腿部", "rest": False, "items": [{"name": "深蹲", "sets": "3", "reps": "12", "weight": "20kg"}, {"name": "箭步蹲", "sets": "3", "reps": "10", "weight": ""}]},
        {"id": sid("fitnessPlan", 2), "weekday": 2, "name": "上肢", "rest": False, "items": [{"name": "俯卧撑", "sets": "4", "reps": "15", "weight": ""}]},
        {"id": sid("fitnessPlan", 3), "weekday": 4, "name": "休息", "rest": True, "items": []},
    ])
    if not any(w.get("date") == today for w in data["workouts"]):
        data["workouts"].append({
            "id": sid("workouts", 1), "date": today, "planId": sid("fitnessPlan", 1), "name": "腿部",
            "items": [{"name": "深蹲", "sets": "3", "reps": "12", "weight": "20kg", "done": True}],
            "completed": False,
        })
        filled.append("workouts")
    put("bodyMetrics", [
        {"id": sid("bodyMetrics", 1), "date": today, "weight": 62.5, "bodyFat": 18.2, "note": "早上空腹"},
        {"id": sid("bodyMetrics", 2), "date": "2026-11-22", "weight": 63.0, "bodyFat": "", "note": ""},
    ])

    # ---- 饮食：今天三餐 + 常用食物 ----
    if not any(m.get("date") == today for m in data["meals"]):
        data["meals"] = data["meals"] + [
            {"id": sid("meals", 1), "date": today, "type": "breakfast", "items": [{"name": "牛奶", "portion": "250ml"}, {"name": "鸡蛋", "portion": "1 个"}]},
            {"id": sid("meals", 2), "date": today, "type": "lunch", "items": [{"name": "米饭", "portion": "1 碗"}, {"name": "青椒肉丝", "portion": "1 份"}]},
            {"id": sid("meals", 3), "date": today, "type": "dinner", "items": [{"name": "火锅", "portion": "周末提前安排"}]},
        ]
        filled.append("meals")
    put("foodLibrary", [
        {"id": sid("foodLibrary", 1), "name": "牛奶", "order": 1},
        {"id": sid("foodLibrary", 2), "name": "鸡蛋", "order": 2},
        {"id": sid("foodLibrary", 3), "name": "米饭", "order": 3},
        {"id": sid("foodLibrary", 4), "name": "火锅", "order": 4},
    ])

    # ---- 游戏娱乐：游戏库 / 时长 / 放松清单 ----
    put("games", [
        {"id": sid("games", 1), "name": "星露谷物语", "platform": "PC", "status": "playing", "rating": "5", "note": "种田使人平静"},
        {"id": sid("games", 2), "name": "塞尔达传说：王国之泪", "platform": "Switch", "status": "want", "rating": "0", "note": "等打折"},
        {"id": sid("games", 3), "name": "艾尔登法环", "platform": "PC", "status": "cleared", "rating": "5", "note": ""},
    ])
    put("playLogs", [
        {"id": sid("playLogs", 1), "date": today, "game": "星露谷物语", "hours": 1.5, "note": "夏天第二年"},
        {"id": sid("playLogs", 2), "date": "2026-11-27", "game": "星露谷物语", "hours": 2, "note": ""},
    ])
    put("leisure", [
        {"id": sid("leisure", 1), "title": "流浪地球 2", "type": "电影", "status": "finished", "rating": "5", "note": ""},
        {"id": sid("leisure", 2), "title": "三体", "type": "书", "status": "watching", "rating": "4", "note": "看到第二部"},
        {"id": sid("leisure", 3), "title": "去海边看日出", "type": "其他", "status": "want", "rating": "0", "note": ""},
    ])

    data["updatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%S")
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(tmp, path)

    total = sum(len(data[c]) for c in COLLECTIONS)
    print("已写入示例数据：")
    for c in COLLECTIONS:
        mark = "新增" if c in filled else "保留"
        print(f"  {mark:2} {c:14} {len(data[c])} 条")
    print(f"全部集合共 {total} 条 → {path}")


if __name__ == "__main__":
    main()
