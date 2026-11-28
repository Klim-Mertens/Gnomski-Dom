"""Three HUD variants, hand-pixeled, in the 'realistic' palette."""
import sys
from PIL import Image, ImageDraw
K=(14,12,18)
def P(img,x,y,c):
    if 0<=x<img.width and 0<=y<img.height: img.putpixel((x,y),c+(255,))
def blit(img,pat,pal,x,y):
    for j,row in enumerate(pat):
        for i,ch in enumerate(row):
            if ch in pal: P(img,x+i,y+j,pal[ch])
def framed_bar(img,x,y,w,h,frac,fill,frame,shine=True):
    f0,f1,f2=frame
    for i in range(w):
        for j in range(h):
            if i in (0,w-1) or j in (0,h-1): c=K
            elif i in (1,w-2) or j in (1,h-2): c=f2 if j==1 else (f0 if j==h-2 else f1)
            else:
                ins=(i-2)<frac*(w-4)
                if ins: c=fill[0] if j==2 and shine else fill[1] if j<h-3 else fill[2]
                else: c=(30,26,32)
            P(img,x+i,y+j,c)
# --- A: "Сталь и кровь" — heart row + steel bars with rivets
HEART=[".kk.kk.","kLRkRrk","kRRRRrk","kRRRrdk",".kRrdk.","..kdk..","...k..."]
def var_a():
    img=Image.new('RGBA',(150,34))
    pal={'k':K,'L':(240,110,90),'R':(176,30,30),'r':(120,18,22),'d':(70,10,14)}
    pe={'k':K,'L':(60,56,62),'R':(46,42,50),'r':(38,34,42),'d':(30,28,34)}
    for n in range(6): blit(img,HEART,pal if n<4 else pe,4+n*9,3)
    framed_bar(img,4,13,80,8,0.7,[(240,110,90),(176,30,30),(110,16,20)],[(60,62,70),(110,114,124),(190,194,200)])
    framed_bar(img,4,23,64,7,0.5,[(250,220,140),(210,160,60),(150,100,30)],[(60,62,70),(110,114,124),(190,194,200)])
    for rx in (6,82): P(img,rx,16,(220,220,225))
    return img
# --- B: "Колба" — round blood flask + thin bars (soulslike)
def var_b():
    img=Image.new('RGBA',(150,40)); d=ImageDraw.Draw(img)
    d.ellipse([2,6,31,35],fill=K); d.ellipse([4,8,29,33],fill=(120,124,132)); d.ellipse([6,10,27,31],fill=(30,26,32))
    d.pieslice([6,10,27,31],0,180,fill=(150,24,26)); d.rectangle([6,19,27,21],fill=(176,30,30))
    P(img,10,13,(240,240,245));P(img,11,13,(240,240,245));P(img,10,14,(200,200,210))
    d.rectangle([13,2,20,7],fill=K); d.rectangle([14,3,19,6],fill=(150,120,80))
    framed_bar(img,34,9,100,8,0.68,[(230,90,70),(160,26,26),(100,14,18)],[(50,46,52),(90,86,94),(150,146,152)])
    framed_bar(img,34,19,76,7,0.45,[(220,230,200),(150,170,120),(90,110,70)],[(50,46,52),(90,86,94),(150,146,152)],shine=False)
    for n in range(3):
        x=36+n*8; d.rectangle([x,28,x+5,34],fill=K); d.rectangle([x+1,29,x+4,33],fill=(176,30,30) if n<2 else (40,36,42)); P(img,x+1,28,(240,120,100))
    return img
# --- C: "Сердца в рамке" — big hearts on a dark stone plate with gold trim
BIG=["..kkk...kkk..",".kLLRk.kRRRk.","kLwLRRkRRRRrk","kLLRRRRRRRRrk","kRRRRRRRRRrdk",".kRRRRRRRrdk.","..kRRRRRrdk..","...kRRRrdk...","....kRrdk....",".....kdk.....","......k......"]
def var_c():
    img=Image.new('RGBA',(150,34)); d=ImageDraw.Draw(img)
    d.rectangle([0,0,96,32],fill=K); d.rectangle([1,1,95,31],fill=(150,110,50)); d.rectangle([2,2,94,30],fill=(34,30,36))
    pal={'k':K,'L':(250,130,110),'w':(255,230,220),'R':(180,32,32),'r':(120,18,22),'d':(70,10,14)}
    half={**pal}; empty={'k':K,'L':(70,64,70),'w':(90,84,90),'R':(56,50,58),'r':(46,40,48),'d':(38,34,40)}
    for n in range(5): blit(img,BIG,pal if n<3 else empty,5+n*15,4)
    framed_bar(img,5,17,86,7,0.55,[(250,220,140),(210,160,60),(150,100,30)],[(90,70,40),(150,110,50),(210,170,90)],shine=False)
    framed_bar(img,5,24,60,6,0.8,[(160,200,240),(90,130,190),(50,80,130)],[(90,70,40),(150,110,50),(210,170,90)],shine=False)
    return img
if __name__=='__main__':
    d=sys.argv[1]
    for n,fn in (('a',var_a),('b',var_b),('c',var_c)): fn().save(f'{d}/hud_{n}.png')
