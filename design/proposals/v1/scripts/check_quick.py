import json
d = json.load(open(r"C:\gravity\today-leaked\src\data\incidents.json", encoding="utf-8"))
qs = ['쿠팡', 'SK텔레콤', 'KT 이동통신', '롯데카드', '롯데온', '페이코', '티빙', '예스24', 'GS25', '11번가', 'LF몰', '현대카드', '강남언니', '따릉이']
for q in qs:
    hits = [i['service'] for i in d if q.lower() in ' '.join([i['company'], i['service'], i['summary'], i['cause'], i['category'], i['articleTitle'], *i['leakedItems'], *i['riskTags']]).lower()]
    print(q, len(hits), hits[:3])
