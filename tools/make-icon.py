from PIL import Image, ImageDraw
from pathlib import Path
root=Path(__file__).resolve().parent.parent
image=Image.new('RGBA',(512,512),(0,0,0,0))
d=ImageDraw.Draw(image)
d.rounded_rectangle((8,8,504,504),radius=112,fill='#0f2747')
d.ellipse((100,-90,590,420),fill='#17447a')
d.polygon([(310,18),(220,130),(322,221),(183,331),(242,498),(358,498),(300,352),(425,237),(306,135),(398,18)],fill='#0e91ac')
d.line([(247,25),(192,130),(290,220),(150,332),(209,490)],fill='#69cfda',width=9,joint='curve')
d.ellipse((123,196,337,320),fill='#f6d68c')
d.polygon([(139,255),(82,207),(89,303)],fill='#f6d68c')
d.polygon([(185,210),(222,166),(265,204)],fill='#ddb164')
d.ellipse((287,232,302,247),fill='#0f2747')
d.arc((194,208,259,308),100,260,fill='#bb8f4b',width=6)
d.line([(342,242),(376,208),(376,115)],fill='#fff4d2',width=6,joint='curve')
image.save(root/'desktop/icon.png')
image.save(root/'desktop/icon.ico',sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
