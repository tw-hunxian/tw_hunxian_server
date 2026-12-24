// 1:1 自 tw_backend/app/Library/District.php；districtList 返回省(id=1)下的市树
export type DistrictNode = {
  parent_id: number
  label: string
  level: string
  value: number
  children?: DistrictNode[]
}

export const DISTRICT_TREE: DistrictNode[] = [
  {
    "parent_id": 1,
    "label": "基隆市",
    "level": "city",
    "value": 2,
    "children": [
      {
        "parent_id": 2,
        "label": "仁愛區",
        "level": "area",
        "value": 24
      },
      {
        "parent_id": 2,
        "label": "信義區",
        "level": "area",
        "value": 25
      },
      {
        "parent_id": 2,
        "label": "中正區",
        "level": "area",
        "value": 26
      },
      {
        "parent_id": 2,
        "label": "中山區",
        "level": "area",
        "value": 27
      },
      {
        "parent_id": 2,
        "label": "安樂區",
        "level": "area",
        "value": 28
      },
      {
        "parent_id": 2,
        "label": "暖暖區",
        "level": "area",
        "value": 29
      },
      {
        "parent_id": 2,
        "label": "七堵區",
        "level": "area",
        "value": 30
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "臺北市",
    "level": "city",
    "value": 3,
    "children": [
      {
        "parent_id": 3,
        "label": "中正區",
        "level": "area",
        "value": 31
      },
      {
        "parent_id": 3,
        "label": "大同區",
        "level": "area",
        "value": 32
      },
      {
        "parent_id": 3,
        "label": "中山區",
        "level": "area",
        "value": 33
      },
      {
        "parent_id": 3,
        "label": "松山區",
        "level": "area",
        "value": 34
      },
      {
        "parent_id": 3,
        "label": "大安區",
        "level": "area",
        "value": 35
      },
      {
        "parent_id": 3,
        "label": "萬華區",
        "level": "area",
        "value": 36
      },
      {
        "parent_id": 3,
        "label": "信義區",
        "level": "area",
        "value": 37
      },
      {
        "parent_id": 3,
        "label": "士林區",
        "level": "area",
        "value": 38
      },
      {
        "parent_id": 3,
        "label": "北投區",
        "level": "area",
        "value": 39
      },
      {
        "parent_id": 3,
        "label": "內湖區",
        "level": "area",
        "value": 40
      },
      {
        "parent_id": 3,
        "label": "南港區",
        "level": "area",
        "value": 41
      },
      {
        "parent_id": 3,
        "label": "文山區",
        "level": "area",
        "value": 42
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "新北市",
    "level": "city",
    "value": 4,
    "children": [
      {
        "parent_id": 4,
        "label": "萬里區",
        "level": "area",
        "value": 43
      },
      {
        "parent_id": 4,
        "label": "金山區",
        "level": "area",
        "value": 44
      },
      {
        "parent_id": 4,
        "label": "板橋區",
        "level": "area",
        "value": 45
      },
      {
        "parent_id": 4,
        "label": "汐止區",
        "level": "area",
        "value": 46
      },
      {
        "parent_id": 4,
        "label": "深坑區",
        "level": "area",
        "value": 47
      },
      {
        "parent_id": 4,
        "label": "石碇區",
        "level": "area",
        "value": 48
      },
      {
        "parent_id": 4,
        "label": "瑞芳區",
        "level": "area",
        "value": 49
      },
      {
        "parent_id": 4,
        "label": "平溪區",
        "level": "area",
        "value": 50
      },
      {
        "parent_id": 4,
        "label": "雙溪區",
        "level": "area",
        "value": 51
      },
      {
        "parent_id": 4,
        "label": "貢寮區",
        "level": "area",
        "value": 52
      },
      {
        "parent_id": 4,
        "label": "新店區",
        "level": "area",
        "value": 53
      },
      {
        "parent_id": 4,
        "label": "坪林區",
        "level": "area",
        "value": 54
      },
      {
        "parent_id": 4,
        "label": "烏來區",
        "level": "area",
        "value": 55
      },
      {
        "parent_id": 4,
        "label": "永和區",
        "level": "area",
        "value": 56
      },
      {
        "parent_id": 4,
        "label": "中和區",
        "level": "area",
        "value": 57
      },
      {
        "parent_id": 4,
        "label": "土城區",
        "level": "area",
        "value": 58
      },
      {
        "parent_id": 4,
        "label": "三峽區",
        "level": "area",
        "value": 59
      },
      {
        "parent_id": 4,
        "label": "樹林區",
        "level": "area",
        "value": 60
      },
      {
        "parent_id": 4,
        "label": "鶯歌區",
        "level": "area",
        "value": 61
      },
      {
        "parent_id": 4,
        "label": "三重區",
        "level": "area",
        "value": 62
      },
      {
        "parent_id": 4,
        "label": "新莊區",
        "level": "area",
        "value": 63
      },
      {
        "parent_id": 4,
        "label": "泰山區",
        "level": "area",
        "value": 64
      },
      {
        "parent_id": 4,
        "label": "林口區",
        "level": "area",
        "value": 65
      },
      {
        "parent_id": 4,
        "label": "蘆洲區",
        "level": "area",
        "value": 66
      },
      {
        "parent_id": 4,
        "label": "五股區",
        "level": "area",
        "value": 67
      },
      {
        "parent_id": 4,
        "label": "八里區",
        "level": "area",
        "value": 68
      },
      {
        "parent_id": 4,
        "label": "淡水區",
        "level": "area",
        "value": 69
      },
      {
        "parent_id": 4,
        "label": "三芝區",
        "level": "area",
        "value": 70
      },
      {
        "parent_id": 4,
        "label": "石門區",
        "level": "area",
        "value": 71
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "桃園市",
    "level": "city",
    "value": 5,
    "children": [
      {
        "parent_id": 5,
        "label": "中壢區",
        "level": "area",
        "value": 72
      },
      {
        "parent_id": 5,
        "label": "平鎮區",
        "level": "area",
        "value": 73
      },
      {
        "parent_id": 5,
        "label": "龍潭區",
        "level": "area",
        "value": 74
      },
      {
        "parent_id": 5,
        "label": "楊梅區",
        "level": "area",
        "value": 75
      },
      {
        "parent_id": 5,
        "label": "新屋區",
        "level": "area",
        "value": 76
      },
      {
        "parent_id": 5,
        "label": "觀音區",
        "level": "area",
        "value": 77
      },
      {
        "parent_id": 5,
        "label": "桃園區",
        "level": "area",
        "value": 78
      },
      {
        "parent_id": 5,
        "label": "龜山區",
        "level": "area",
        "value": 79
      },
      {
        "parent_id": 5,
        "label": "八德區",
        "level": "area",
        "value": 80
      },
      {
        "parent_id": 5,
        "label": "大溪區",
        "level": "area",
        "value": 81
      },
      {
        "parent_id": 5,
        "label": "復興區",
        "level": "area",
        "value": 82
      },
      {
        "parent_id": 5,
        "label": "大園區",
        "level": "area",
        "value": 83
      },
      {
        "parent_id": 5,
        "label": "蘆竹區",
        "level": "area",
        "value": 84
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "新竹市",
    "level": "city",
    "value": 6,
    "children": [
      {
        "parent_id": 6,
        "label": "東區",
        "level": "area",
        "value": 85
      },
      {
        "parent_id": 6,
        "label": "北區",
        "level": "area",
        "value": 86
      },
      {
        "parent_id": 6,
        "label": "香山區",
        "level": "area",
        "value": 87
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "新竹縣",
    "level": "city",
    "value": 7,
    "children": [
      {
        "parent_id": 7,
        "label": "竹北市",
        "level": "area",
        "value": 88
      },
      {
        "parent_id": 7,
        "label": "湖口鄉",
        "level": "area",
        "value": 89
      },
      {
        "parent_id": 7,
        "label": "新豐鄉",
        "level": "area",
        "value": 90
      },
      {
        "parent_id": 7,
        "label": "新埔鎮",
        "level": "area",
        "value": 91
      },
      {
        "parent_id": 7,
        "label": "關西鎮",
        "level": "area",
        "value": 92
      },
      {
        "parent_id": 7,
        "label": "芎林鄉",
        "level": "area",
        "value": 93
      },
      {
        "parent_id": 7,
        "label": "寶山鄉",
        "level": "area",
        "value": 94
      },
      {
        "parent_id": 7,
        "label": "竹東鎮",
        "level": "area",
        "value": 95
      },
      {
        "parent_id": 7,
        "label": "五峰鄉",
        "level": "area",
        "value": 96
      },
      {
        "parent_id": 7,
        "label": "橫山鄉",
        "level": "area",
        "value": 97
      },
      {
        "parent_id": 7,
        "label": "尖石鄉",
        "level": "area",
        "value": 98
      },
      {
        "parent_id": 7,
        "label": "北埔鄉",
        "level": "area",
        "value": 99
      },
      {
        "parent_id": 7,
        "label": "峨眉鄉",
        "level": "area",
        "value": 100
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "苗栗縣",
    "level": "city",
    "value": 8,
    "children": [
      {
        "parent_id": 8,
        "label": "竹南鎮",
        "level": "area",
        "value": 101
      },
      {
        "parent_id": 8,
        "label": "頭份市",
        "level": "area",
        "value": 102
      },
      {
        "parent_id": 8,
        "label": "三灣鄉",
        "level": "area",
        "value": 103
      },
      {
        "parent_id": 8,
        "label": "南庄鄉",
        "level": "area",
        "value": 104
      },
      {
        "parent_id": 8,
        "label": "獅潭鄉",
        "level": "area",
        "value": 105
      },
      {
        "parent_id": 8,
        "label": "後龍鎮",
        "level": "area",
        "value": 106
      },
      {
        "parent_id": 8,
        "label": "通霄鎮",
        "level": "area",
        "value": 107
      },
      {
        "parent_id": 8,
        "label": "苑裡鎮",
        "level": "area",
        "value": 108
      },
      {
        "parent_id": 8,
        "label": "苗栗市",
        "level": "area",
        "value": 109
      },
      {
        "parent_id": 8,
        "label": "造橋鄉",
        "level": "area",
        "value": 110
      },
      {
        "parent_id": 8,
        "label": "頭屋鄉",
        "level": "area",
        "value": 111
      },
      {
        "parent_id": 8,
        "label": "公館鄉",
        "level": "area",
        "value": 112
      },
      {
        "parent_id": 8,
        "label": "大湖鄉",
        "level": "area",
        "value": 113
      },
      {
        "parent_id": 8,
        "label": "泰安鄉",
        "level": "area",
        "value": 114
      },
      {
        "parent_id": 8,
        "label": "銅鑼鄉",
        "level": "area",
        "value": 115
      },
      {
        "parent_id": 8,
        "label": "三義鄉",
        "level": "area",
        "value": 116
      },
      {
        "parent_id": 8,
        "label": "西湖鄉",
        "level": "area",
        "value": 117
      },
      {
        "parent_id": 8,
        "label": "卓蘭鎮",
        "level": "area",
        "value": 118
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "臺中市",
    "level": "city",
    "value": 9,
    "children": [
      {
        "parent_id": 9,
        "label": "中區",
        "level": "area",
        "value": 119
      },
      {
        "parent_id": 9,
        "label": "東區",
        "level": "area",
        "value": 120
      },
      {
        "parent_id": 9,
        "label": "南區",
        "level": "area",
        "value": 121
      },
      {
        "parent_id": 9,
        "label": "西區",
        "level": "area",
        "value": 122
      },
      {
        "parent_id": 9,
        "label": "北區",
        "level": "area",
        "value": 123
      },
      {
        "parent_id": 9,
        "label": "北屯區",
        "level": "area",
        "value": 124
      },
      {
        "parent_id": 9,
        "label": "西屯區",
        "level": "area",
        "value": 125
      },
      {
        "parent_id": 9,
        "label": "南屯區",
        "level": "area",
        "value": 126
      },
      {
        "parent_id": 9,
        "label": "太平區",
        "level": "area",
        "value": 127
      },
      {
        "parent_id": 9,
        "label": "大里區",
        "level": "area",
        "value": 128
      },
      {
        "parent_id": 9,
        "label": "霧峰區",
        "level": "area",
        "value": 129
      },
      {
        "parent_id": 9,
        "label": "烏日區",
        "level": "area",
        "value": 130
      },
      {
        "parent_id": 9,
        "label": "豐原區",
        "level": "area",
        "value": 131
      },
      {
        "parent_id": 9,
        "label": "后里區",
        "level": "area",
        "value": 132
      },
      {
        "parent_id": 9,
        "label": "石岡區",
        "level": "area",
        "value": 133
      },
      {
        "parent_id": 9,
        "label": "東勢區",
        "level": "area",
        "value": 134
      },
      {
        "parent_id": 9,
        "label": "和平區",
        "level": "area",
        "value": 135
      },
      {
        "parent_id": 9,
        "label": "新社區",
        "level": "area",
        "value": 136
      },
      {
        "parent_id": 9,
        "label": "潭子區",
        "level": "area",
        "value": 137
      },
      {
        "parent_id": 9,
        "label": "大雅區",
        "level": "area",
        "value": 138
      },
      {
        "parent_id": 9,
        "label": "神岡區",
        "level": "area",
        "value": 139
      },
      {
        "parent_id": 9,
        "label": "大肚區",
        "level": "area",
        "value": 140
      },
      {
        "parent_id": 9,
        "label": "沙鹿區",
        "level": "area",
        "value": 141
      },
      {
        "parent_id": 9,
        "label": "龍井區",
        "level": "area",
        "value": 142
      },
      {
        "parent_id": 9,
        "label": "梧棲區",
        "level": "area",
        "value": 143
      },
      {
        "parent_id": 9,
        "label": "清水區",
        "level": "area",
        "value": 144
      },
      {
        "parent_id": 9,
        "label": "大甲區",
        "level": "area",
        "value": 145
      },
      {
        "parent_id": 9,
        "label": "外埔區",
        "level": "area",
        "value": 146
      },
      {
        "parent_id": 9,
        "label": "大安區",
        "level": "area",
        "value": 147
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "彰化縣",
    "level": "city",
    "value": 10,
    "children": [
      {
        "parent_id": 10,
        "label": "彰化市",
        "level": "area",
        "value": 148
      },
      {
        "parent_id": 10,
        "label": "芬園鄉",
        "level": "area",
        "value": 149
      },
      {
        "parent_id": 10,
        "label": "花壇鄉",
        "level": "area",
        "value": 150
      },
      {
        "parent_id": 10,
        "label": "秀水鄉",
        "level": "area",
        "value": 151
      },
      {
        "parent_id": 10,
        "label": "鹿港鎮",
        "level": "area",
        "value": 152
      },
      {
        "parent_id": 10,
        "label": "福興鄉",
        "level": "area",
        "value": 153
      },
      {
        "parent_id": 10,
        "label": "線西鄉",
        "level": "area",
        "value": 154
      },
      {
        "parent_id": 10,
        "label": "和美鎮",
        "level": "area",
        "value": 155
      },
      {
        "parent_id": 10,
        "label": "伸港鄉",
        "level": "area",
        "value": 156
      },
      {
        "parent_id": 10,
        "label": "員林市",
        "level": "area",
        "value": 157
      },
      {
        "parent_id": 10,
        "label": "社頭鄉",
        "level": "area",
        "value": 158
      },
      {
        "parent_id": 10,
        "label": "永靖鄉",
        "level": "area",
        "value": 159
      },
      {
        "parent_id": 10,
        "label": "埔心鄉",
        "level": "area",
        "value": 160
      },
      {
        "parent_id": 10,
        "label": "溪湖鎮",
        "level": "area",
        "value": 161
      },
      {
        "parent_id": 10,
        "label": "大村鄉",
        "level": "area",
        "value": 162
      },
      {
        "parent_id": 10,
        "label": "埔鹽鄉",
        "level": "area",
        "value": 163
      },
      {
        "parent_id": 10,
        "label": "田中鎮",
        "level": "area",
        "value": 164
      },
      {
        "parent_id": 10,
        "label": "北斗鎮",
        "level": "area",
        "value": 165
      },
      {
        "parent_id": 10,
        "label": "田尾鄉",
        "level": "area",
        "value": 166
      },
      {
        "parent_id": 10,
        "label": "埤頭鄉",
        "level": "area",
        "value": 167
      },
      {
        "parent_id": 10,
        "label": "溪州鄉",
        "level": "area",
        "value": 168
      },
      {
        "parent_id": 10,
        "label": "竹塘鄉",
        "level": "area",
        "value": 169
      },
      {
        "parent_id": 10,
        "label": "二林鎮",
        "level": "area",
        "value": 170
      },
      {
        "parent_id": 10,
        "label": "大城鄉",
        "level": "area",
        "value": 171
      },
      {
        "parent_id": 10,
        "label": "芳苑鄉",
        "level": "area",
        "value": 172
      },
      {
        "parent_id": 10,
        "label": "二水鄉",
        "level": "area",
        "value": 173
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "南投縣",
    "level": "city",
    "value": 11,
    "children": [
      {
        "parent_id": 11,
        "label": "南投市",
        "level": "area",
        "value": 174
      },
      {
        "parent_id": 11,
        "label": "中寮鄉",
        "level": "area",
        "value": 175
      },
      {
        "parent_id": 11,
        "label": "草屯鎮",
        "level": "area",
        "value": 176
      },
      {
        "parent_id": 11,
        "label": "國姓鄉",
        "level": "area",
        "value": 177
      },
      {
        "parent_id": 11,
        "label": "埔里鎮",
        "level": "area",
        "value": 178
      },
      {
        "parent_id": 11,
        "label": "仁愛鄉",
        "level": "area",
        "value": 179
      },
      {
        "parent_id": 11,
        "label": "名間鄉",
        "level": "area",
        "value": 180
      },
      {
        "parent_id": 11,
        "label": "集集鎮",
        "level": "area",
        "value": 181
      },
      {
        "parent_id": 11,
        "label": "水里鄉",
        "level": "area",
        "value": 182
      },
      {
        "parent_id": 11,
        "label": "魚池鄉",
        "level": "area",
        "value": 183
      },
      {
        "parent_id": 11,
        "label": "信義鄉",
        "level": "area",
        "value": 184
      },
      {
        "parent_id": 11,
        "label": "竹山鎮",
        "level": "area",
        "value": 185
      },
      {
        "parent_id": 11,
        "label": "鹿谷鄉",
        "level": "area",
        "value": 186
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "雲林縣",
    "level": "city",
    "value": 12,
    "children": [
      {
        "parent_id": 12,
        "label": "斗南鎮",
        "level": "area",
        "value": 187
      },
      {
        "parent_id": 12,
        "label": "大埤鄉",
        "level": "area",
        "value": 188
      },
      {
        "parent_id": 12,
        "label": "虎尾鎮",
        "level": "area",
        "value": 189
      },
      {
        "parent_id": 12,
        "label": "土庫鎮",
        "level": "area",
        "value": 190
      },
      {
        "parent_id": 12,
        "label": "褒忠鄉",
        "level": "area",
        "value": 191
      },
      {
        "parent_id": 12,
        "label": "東勢鄉",
        "level": "area",
        "value": 192
      },
      {
        "parent_id": 12,
        "label": "臺西鄉",
        "level": "area",
        "value": 193
      },
      {
        "parent_id": 12,
        "label": "崙背鄉",
        "level": "area",
        "value": 194
      },
      {
        "parent_id": 12,
        "label": "麥寮鄉",
        "level": "area",
        "value": 195
      },
      {
        "parent_id": 12,
        "label": "斗六市",
        "level": "area",
        "value": 196
      },
      {
        "parent_id": 12,
        "label": "林內鄉",
        "level": "area",
        "value": 197
      },
      {
        "parent_id": 12,
        "label": "古坑鄉",
        "level": "area",
        "value": 198
      },
      {
        "parent_id": 12,
        "label": "莿桐鄉",
        "level": "area",
        "value": 199
      },
      {
        "parent_id": 12,
        "label": "西螺鎮",
        "level": "area",
        "value": 200
      },
      {
        "parent_id": 12,
        "label": "二崙鄉",
        "level": "area",
        "value": 201
      },
      {
        "parent_id": 12,
        "label": "北港鎮",
        "level": "area",
        "value": 202
      },
      {
        "parent_id": 12,
        "label": "水林鄉",
        "level": "area",
        "value": 203
      },
      {
        "parent_id": 12,
        "label": "口湖鄉",
        "level": "area",
        "value": 204
      },
      {
        "parent_id": 12,
        "label": "四湖鄉",
        "level": "area",
        "value": 205
      },
      {
        "parent_id": 12,
        "label": "元長鄉",
        "level": "area",
        "value": 206
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "嘉義市",
    "level": "city",
    "value": 13,
    "children": [
      {
        "parent_id": 13,
        "label": "東區",
        "level": "area",
        "value": 207
      },
      {
        "parent_id": 13,
        "label": "西區",
        "level": "area",
        "value": 208
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "嘉義縣",
    "level": "city",
    "value": 14,
    "children": [
      {
        "parent_id": 14,
        "label": "番路鄉",
        "level": "area",
        "value": 209
      },
      {
        "parent_id": 14,
        "label": "梅山鄉",
        "level": "area",
        "value": 210
      },
      {
        "parent_id": 14,
        "label": "竹崎鄉",
        "level": "area",
        "value": 211
      },
      {
        "parent_id": 14,
        "label": "阿里山鄉",
        "level": "area",
        "value": 212
      },
      {
        "parent_id": 14,
        "label": "中埔鄉",
        "level": "area",
        "value": 213
      },
      {
        "parent_id": 14,
        "label": "大埔鄉",
        "level": "area",
        "value": 214
      },
      {
        "parent_id": 14,
        "label": "水上鄉",
        "level": "area",
        "value": 215
      },
      {
        "parent_id": 14,
        "label": "鹿草鄉",
        "level": "area",
        "value": 216
      },
      {
        "parent_id": 14,
        "label": "太保市",
        "level": "area",
        "value": 217
      },
      {
        "parent_id": 14,
        "label": "朴子市",
        "level": "area",
        "value": 218
      },
      {
        "parent_id": 14,
        "label": "東石鄉",
        "level": "area",
        "value": 219
      },
      {
        "parent_id": 14,
        "label": "六腳鄉",
        "level": "area",
        "value": 220
      },
      {
        "parent_id": 14,
        "label": "新港鄉",
        "level": "area",
        "value": 221
      },
      {
        "parent_id": 14,
        "label": "民雄鄉",
        "level": "area",
        "value": 222
      },
      {
        "parent_id": 14,
        "label": "大林鎮",
        "level": "area",
        "value": 223
      },
      {
        "parent_id": 14,
        "label": "溪口鄉",
        "level": "area",
        "value": 224
      },
      {
        "parent_id": 14,
        "label": "義竹鄉",
        "level": "area",
        "value": 225
      },
      {
        "parent_id": 14,
        "label": "布袋鎮",
        "level": "area",
        "value": 226
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "臺南市",
    "level": "city",
    "value": 15,
    "children": [
      {
        "parent_id": 15,
        "label": "中西區",
        "level": "area",
        "value": 227
      },
      {
        "parent_id": 15,
        "label": "東區",
        "level": "area",
        "value": 228
      },
      {
        "parent_id": 15,
        "label": "南區",
        "level": "area",
        "value": 229
      },
      {
        "parent_id": 15,
        "label": "北區",
        "level": "area",
        "value": 230
      },
      {
        "parent_id": 15,
        "label": "安平區",
        "level": "area",
        "value": 231
      },
      {
        "parent_id": 15,
        "label": "安南區",
        "level": "area",
        "value": 232
      },
      {
        "parent_id": 15,
        "label": "永康區",
        "level": "area",
        "value": 233
      },
      {
        "parent_id": 15,
        "label": "歸仁區",
        "level": "area",
        "value": 234
      },
      {
        "parent_id": 15,
        "label": "新化區",
        "level": "area",
        "value": 235
      },
      {
        "parent_id": 15,
        "label": "左鎮區",
        "level": "area",
        "value": 236
      },
      {
        "parent_id": 15,
        "label": "玉井區",
        "level": "area",
        "value": 237
      },
      {
        "parent_id": 15,
        "label": "楠西區",
        "level": "area",
        "value": 238
      },
      {
        "parent_id": 15,
        "label": "南化區",
        "level": "area",
        "value": 239
      },
      {
        "parent_id": 15,
        "label": "仁德區",
        "level": "area",
        "value": 240
      },
      {
        "parent_id": 15,
        "label": "關廟區",
        "level": "area",
        "value": 241
      },
      {
        "parent_id": 15,
        "label": "龍崎區",
        "level": "area",
        "value": 242
      },
      {
        "parent_id": 15,
        "label": "官田區",
        "level": "area",
        "value": 243
      },
      {
        "parent_id": 15,
        "label": "麻豆區",
        "level": "area",
        "value": 244
      },
      {
        "parent_id": 15,
        "label": "佳里區",
        "level": "area",
        "value": 245
      },
      {
        "parent_id": 15,
        "label": "西港區",
        "level": "area",
        "value": 246
      },
      {
        "parent_id": 15,
        "label": "七股區",
        "level": "area",
        "value": 247
      },
      {
        "parent_id": 15,
        "label": "將軍區",
        "level": "area",
        "value": 248
      },
      {
        "parent_id": 15,
        "label": "學甲區",
        "level": "area",
        "value": 249
      },
      {
        "parent_id": 15,
        "label": "北門區",
        "level": "area",
        "value": 250
      },
      {
        "parent_id": 15,
        "label": "新營區",
        "level": "area",
        "value": 251
      },
      {
        "parent_id": 15,
        "label": "後壁區",
        "level": "area",
        "value": 252
      },
      {
        "parent_id": 15,
        "label": "白河區",
        "level": "area",
        "value": 253
      },
      {
        "parent_id": 15,
        "label": "東山區",
        "level": "area",
        "value": 254
      },
      {
        "parent_id": 15,
        "label": "六甲區",
        "level": "area",
        "value": 255
      },
      {
        "parent_id": 15,
        "label": "下營區",
        "level": "area",
        "value": 256
      },
      {
        "parent_id": 15,
        "label": "柳營區",
        "level": "area",
        "value": 257
      },
      {
        "parent_id": 15,
        "label": "鹽水區",
        "level": "area",
        "value": 258
      },
      {
        "parent_id": 15,
        "label": "善化區",
        "level": "area",
        "value": 259
      },
      {
        "parent_id": 15,
        "label": "大內區",
        "level": "area",
        "value": 260
      },
      {
        "parent_id": 15,
        "label": "山上區",
        "level": "area",
        "value": 261
      },
      {
        "parent_id": 15,
        "label": "新市區",
        "level": "area",
        "value": 262
      },
      {
        "parent_id": 15,
        "label": "安定區",
        "level": "area",
        "value": 263
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "高雄市",
    "level": "city",
    "value": 16,
    "children": [
      {
        "parent_id": 16,
        "label": "新興區",
        "level": "area",
        "value": 264
      },
      {
        "parent_id": 16,
        "label": "前金區",
        "level": "area",
        "value": 265
      },
      {
        "parent_id": 16,
        "label": "苓雅區",
        "level": "area",
        "value": 266
      },
      {
        "parent_id": 16,
        "label": "鹽埕區",
        "level": "area",
        "value": 267
      },
      {
        "parent_id": 16,
        "label": "鼓山區",
        "level": "area",
        "value": 268
      },
      {
        "parent_id": 16,
        "label": "旗津區",
        "level": "area",
        "value": 269
      },
      {
        "parent_id": 16,
        "label": "前鎮區",
        "level": "area",
        "value": 270
      },
      {
        "parent_id": 16,
        "label": "三民區",
        "level": "area",
        "value": 271
      },
      {
        "parent_id": 16,
        "label": "楠梓區",
        "level": "area",
        "value": 272
      },
      {
        "parent_id": 16,
        "label": "小港區",
        "level": "area",
        "value": 273
      },
      {
        "parent_id": 16,
        "label": "左營區",
        "level": "area",
        "value": 274
      },
      {
        "parent_id": 16,
        "label": "仁武區",
        "level": "area",
        "value": 275
      },
      {
        "parent_id": 16,
        "label": "大社區",
        "level": "area",
        "value": 276
      },
      {
        "parent_id": 16,
        "label": "東沙群島",
        "level": "area",
        "value": 277
      },
      {
        "parent_id": 16,
        "label": "南沙群島",
        "level": "area",
        "value": 278
      },
      {
        "parent_id": 16,
        "label": "岡山區",
        "level": "area",
        "value": 279
      },
      {
        "parent_id": 16,
        "label": "路竹區",
        "level": "area",
        "value": 280
      },
      {
        "parent_id": 16,
        "label": "阿蓮區",
        "level": "area",
        "value": 281
      },
      {
        "parent_id": 16,
        "label": "田寮區",
        "level": "area",
        "value": 282
      },
      {
        "parent_id": 16,
        "label": "燕巢區",
        "level": "area",
        "value": 283
      },
      {
        "parent_id": 16,
        "label": "橋頭區",
        "level": "area",
        "value": 284
      },
      {
        "parent_id": 16,
        "label": "梓官區",
        "level": "area",
        "value": 285
      },
      {
        "parent_id": 16,
        "label": "彌陀區",
        "level": "area",
        "value": 286
      },
      {
        "parent_id": 16,
        "label": "永安區",
        "level": "area",
        "value": 287
      },
      {
        "parent_id": 16,
        "label": "湖內區",
        "level": "area",
        "value": 288
      },
      {
        "parent_id": 16,
        "label": "鳳山區",
        "level": "area",
        "value": 289
      },
      {
        "parent_id": 16,
        "label": "大寮區",
        "level": "area",
        "value": 290
      },
      {
        "parent_id": 16,
        "label": "林園區",
        "level": "area",
        "value": 291
      },
      {
        "parent_id": 16,
        "label": "鳥松區",
        "level": "area",
        "value": 292
      },
      {
        "parent_id": 16,
        "label": "大樹區",
        "level": "area",
        "value": 293
      },
      {
        "parent_id": 16,
        "label": "旗山區",
        "level": "area",
        "value": 294
      },
      {
        "parent_id": 16,
        "label": "美濃區",
        "level": "area",
        "value": 295
      },
      {
        "parent_id": 16,
        "label": "六龜區",
        "level": "area",
        "value": 296
      },
      {
        "parent_id": 16,
        "label": "內門區",
        "level": "area",
        "value": 297
      },
      {
        "parent_id": 16,
        "label": "杉林區",
        "level": "area",
        "value": 298
      },
      {
        "parent_id": 16,
        "label": "甲仙區",
        "level": "area",
        "value": 299
      },
      {
        "parent_id": 16,
        "label": "桃源區",
        "level": "area",
        "value": 300
      },
      {
        "parent_id": 16,
        "label": "那瑪夏區",
        "level": "area",
        "value": 301
      },
      {
        "parent_id": 16,
        "label": "茂林區",
        "level": "area",
        "value": 302
      },
      {
        "parent_id": 16,
        "label": "茄萣區",
        "level": "area",
        "value": 303
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "屏東縣",
    "level": "city",
    "value": 17,
    "children": [
      {
        "parent_id": 17,
        "label": "屏東市",
        "level": "area",
        "value": 304
      },
      {
        "parent_id": 17,
        "label": "三地門鄉",
        "level": "area",
        "value": 305
      },
      {
        "parent_id": 17,
        "label": "霧臺鄉",
        "level": "area",
        "value": 306
      },
      {
        "parent_id": 17,
        "label": "瑪家鄉",
        "level": "area",
        "value": 307
      },
      {
        "parent_id": 17,
        "label": "九如鄉",
        "level": "area",
        "value": 308
      },
      {
        "parent_id": 17,
        "label": "里港鄉",
        "level": "area",
        "value": 309
      },
      {
        "parent_id": 17,
        "label": "高樹鄉",
        "level": "area",
        "value": 310
      },
      {
        "parent_id": 17,
        "label": "鹽埔鄉",
        "level": "area",
        "value": 311
      },
      {
        "parent_id": 17,
        "label": "長治鄉",
        "level": "area",
        "value": 312
      },
      {
        "parent_id": 17,
        "label": "麟洛鄉",
        "level": "area",
        "value": 313
      },
      {
        "parent_id": 17,
        "label": "竹田鄉",
        "level": "area",
        "value": 314
      },
      {
        "parent_id": 17,
        "label": "內埔鄉",
        "level": "area",
        "value": 315
      },
      {
        "parent_id": 17,
        "label": "萬丹鄉",
        "level": "area",
        "value": 316
      },
      {
        "parent_id": 17,
        "label": "潮州鎮",
        "level": "area",
        "value": 317
      },
      {
        "parent_id": 17,
        "label": "泰武鄉",
        "level": "area",
        "value": 318
      },
      {
        "parent_id": 17,
        "label": "來義鄉",
        "level": "area",
        "value": 319
      },
      {
        "parent_id": 17,
        "label": "萬巒鄉",
        "level": "area",
        "value": 320
      },
      {
        "parent_id": 17,
        "label": "崁頂鄉",
        "level": "area",
        "value": 321
      },
      {
        "parent_id": 17,
        "label": "新埤鄉",
        "level": "area",
        "value": 322
      },
      {
        "parent_id": 17,
        "label": "南州鄉",
        "level": "area",
        "value": 323
      },
      {
        "parent_id": 17,
        "label": "林邊鄉",
        "level": "area",
        "value": 324
      },
      {
        "parent_id": 17,
        "label": "東港鎮",
        "level": "area",
        "value": 325
      },
      {
        "parent_id": 17,
        "label": "琉球鄉",
        "level": "area",
        "value": 326
      },
      {
        "parent_id": 17,
        "label": "佳冬鄉",
        "level": "area",
        "value": 327
      },
      {
        "parent_id": 17,
        "label": "新園鄉",
        "level": "area",
        "value": 328
      },
      {
        "parent_id": 17,
        "label": "枋寮鄉",
        "level": "area",
        "value": 329
      },
      {
        "parent_id": 17,
        "label": "枋山鄉",
        "level": "area",
        "value": 330
      },
      {
        "parent_id": 17,
        "label": "春日鄉",
        "level": "area",
        "value": 331
      },
      {
        "parent_id": 17,
        "label": "獅子鄉",
        "level": "area",
        "value": 332
      },
      {
        "parent_id": 17,
        "label": "車城鄉",
        "level": "area",
        "value": 333
      },
      {
        "parent_id": 17,
        "label": "牡丹鄉",
        "level": "area",
        "value": 334
      },
      {
        "parent_id": 17,
        "label": "恆春鎮",
        "level": "area",
        "value": 335
      },
      {
        "parent_id": 17,
        "label": "滿州鄉",
        "level": "area",
        "value": 336
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "臺東縣",
    "level": "city",
    "value": 18,
    "children": [
      {
        "parent_id": 18,
        "label": "臺東市",
        "level": "area",
        "value": 337
      },
      {
        "parent_id": 18,
        "label": "綠島鄉",
        "level": "area",
        "value": 338
      },
      {
        "parent_id": 18,
        "label": "蘭嶼鄉",
        "level": "area",
        "value": 339
      },
      {
        "parent_id": 18,
        "label": "延平鄉",
        "level": "area",
        "value": 340
      },
      {
        "parent_id": 18,
        "label": "卑南鄉",
        "level": "area",
        "value": 341
      },
      {
        "parent_id": 18,
        "label": "鹿野鄉",
        "level": "area",
        "value": 342
      },
      {
        "parent_id": 18,
        "label": "關山鎮",
        "level": "area",
        "value": 343
      },
      {
        "parent_id": 18,
        "label": "海端鄉",
        "level": "area",
        "value": 344
      },
      {
        "parent_id": 18,
        "label": "池上鄉",
        "level": "area",
        "value": 345
      },
      {
        "parent_id": 18,
        "label": "東河鄉",
        "level": "area",
        "value": 346
      },
      {
        "parent_id": 18,
        "label": "成功鎮",
        "level": "area",
        "value": 347
      },
      {
        "parent_id": 18,
        "label": "長濱鄉",
        "level": "area",
        "value": 348
      },
      {
        "parent_id": 18,
        "label": "太麻里鄉",
        "level": "area",
        "value": 349
      },
      {
        "parent_id": 18,
        "label": "金峰鄉",
        "level": "area",
        "value": 350
      },
      {
        "parent_id": 18,
        "label": "大武鄉",
        "level": "area",
        "value": 351
      },
      {
        "parent_id": 18,
        "label": "達仁鄉",
        "level": "area",
        "value": 352
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "花蓮縣",
    "level": "city",
    "value": 19,
    "children": [
      {
        "parent_id": 19,
        "label": "花蓮市",
        "level": "area",
        "value": 353
      },
      {
        "parent_id": 19,
        "label": "新城鄉",
        "level": "area",
        "value": 354
      },
      {
        "parent_id": 19,
        "label": "秀林鄉",
        "level": "area",
        "value": 355
      },
      {
        "parent_id": 19,
        "label": "吉安鄉",
        "level": "area",
        "value": 356
      },
      {
        "parent_id": 19,
        "label": "壽豐鄉",
        "level": "area",
        "value": 357
      },
      {
        "parent_id": 19,
        "label": "鳳林鎮",
        "level": "area",
        "value": 358
      },
      {
        "parent_id": 19,
        "label": "光復鄉",
        "level": "area",
        "value": 359
      },
      {
        "parent_id": 19,
        "label": "豐濱鄉",
        "level": "area",
        "value": 360
      },
      {
        "parent_id": 19,
        "label": "瑞穗鄉",
        "level": "area",
        "value": 361
      },
      {
        "parent_id": 19,
        "label": "萬榮鄉",
        "level": "area",
        "value": 362
      },
      {
        "parent_id": 19,
        "label": "玉里鎮",
        "level": "area",
        "value": 363
      },
      {
        "parent_id": 19,
        "label": "卓溪鄉",
        "level": "area",
        "value": 364
      },
      {
        "parent_id": 19,
        "label": "富里鄉",
        "level": "area",
        "value": 365
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "宜蘭縣",
    "level": "city",
    "value": 20,
    "children": [
      {
        "parent_id": 20,
        "label": "宜蘭市",
        "level": "area",
        "value": 366
      },
      {
        "parent_id": 20,
        "label": "頭城鎮",
        "level": "area",
        "value": 367
      },
      {
        "parent_id": 20,
        "label": "礁溪鄉",
        "level": "area",
        "value": 368
      },
      {
        "parent_id": 20,
        "label": "壯圍鄉",
        "level": "area",
        "value": 369
      },
      {
        "parent_id": 20,
        "label": "員山鄉",
        "level": "area",
        "value": 370
      },
      {
        "parent_id": 20,
        "label": "羅東鎮",
        "level": "area",
        "value": 371
      },
      {
        "parent_id": 20,
        "label": "三星鄉",
        "level": "area",
        "value": 372
      },
      {
        "parent_id": 20,
        "label": "大同鄉",
        "level": "area",
        "value": 373
      },
      {
        "parent_id": 20,
        "label": "五結鄉",
        "level": "area",
        "value": 374
      },
      {
        "parent_id": 20,
        "label": "冬山鄉",
        "level": "area",
        "value": 375
      },
      {
        "parent_id": 20,
        "label": "蘇澳鎮",
        "level": "area",
        "value": 376
      },
      {
        "parent_id": 20,
        "label": "南澳鄉",
        "level": "area",
        "value": 377
      },
      {
        "parent_id": 20,
        "label": "釣魚臺",
        "level": "area",
        "value": 378
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "澎湖縣",
    "level": "city",
    "value": 21,
    "children": [
      {
        "parent_id": 21,
        "label": "馬公市",
        "level": "area",
        "value": 379
      },
      {
        "parent_id": 21,
        "label": "西嶼鄉",
        "level": "area",
        "value": 380
      },
      {
        "parent_id": 21,
        "label": "望安鄉",
        "level": "area",
        "value": 381
      },
      {
        "parent_id": 21,
        "label": "七美鄉",
        "level": "area",
        "value": 382
      },
      {
        "parent_id": 21,
        "label": "白沙鄉",
        "level": "area",
        "value": 383
      },
      {
        "parent_id": 21,
        "label": "湖西鄉",
        "level": "area",
        "value": 384
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "金門縣",
    "level": "city",
    "value": 22,
    "children": [
      {
        "parent_id": 22,
        "label": "金沙鎮",
        "level": "area",
        "value": 385
      },
      {
        "parent_id": 22,
        "label": "金湖鎮",
        "level": "area",
        "value": 386
      },
      {
        "parent_id": 22,
        "label": "金寧鄉",
        "level": "area",
        "value": 387
      },
      {
        "parent_id": 22,
        "label": "金城鎮",
        "level": "area",
        "value": 388
      },
      {
        "parent_id": 22,
        "label": "烈嶼鄉",
        "level": "area",
        "value": 389
      },
      {
        "parent_id": 22,
        "label": "烏坵鄉",
        "level": "area",
        "value": 390
      }
    ]
  },
  {
    "parent_id": 1,
    "label": "連江縣",
    "level": "city",
    "value": 23,
    "children": [
      {
        "parent_id": 23,
        "label": "南竿鄉",
        "level": "area",
        "value": 391
      },
      {
        "parent_id": 23,
        "label": "北竿鄉",
        "level": "area",
        "value": 392
      },
      {
        "parent_id": 23,
        "label": "莒光鄉",
        "level": "area",
        "value": 393
      },
      {
        "parent_id": 23,
        "label": "東引鄉",
        "level": "area",
        "value": 394
      }
    ]
  }
]
