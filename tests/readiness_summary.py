"""Local regression evidence. Takes the QA output folder as an argument."""
import json
import re
import sys
from pathlib import Path
from PIL import Image

def compare(folder):
    for page in ["home","image-compressor","passport"]:
        sheet=Image.new("RGB",(1028,1360))
        for n,theme in enumerate(["light","dark"]):
            for j,run in enumerate(["pre","final"]):
                for x,w in [(0,360),(144,768),(452,1440)]:
                    with Image.open(folder/run/f"{page}{theme}{w}.png") as shot:
                        sheet.paste(shot.resize((round(w*.4),340)),(x,(n*2+j)*340))
        sheet.save(folder/(page+"-review.jpg"),quality=87)
    for run in ["pre","final"]:
        data=(folder/(run+".log")).read_bytes()
        lines=data.decode("utf16" if data.startswith(b"\xff\xfe") else "utf8").splitlines()
        for page in ["home","image-compressor","passport"]:
            shifts=[]
            for line in lines:
                if not line.startswith(page+" "): continue
                name,width,theme,payload=line.split(" ",3)
                actual,events,asset=json.loads(payload)
                assert actual<=int(width),line
                shifts.append(sum(v for v,_ in events))
            print(run,page,len(shifts),round(max(shifts),5),sum(x>.1 for x in shifts))
            assert len(shifts)==24

if __name__=="__main__":
    compare(Path(sys.argv[1]))
