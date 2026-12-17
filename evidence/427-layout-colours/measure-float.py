import json,sys
from PIL import Image
def lum(c):
    f=lambda x:(x/255/12.92) if x/255<=0.03928 else ((x/255+0.055)/1.055)**2.4
    return 0.2126*f(c[0])+0.7152*f(c[1])+0.0722*f(c[2])
def ratio(a,b):
    x,y=sorted([lum(a),lum(b)],reverse=True); return round((x+0.05)/(y+0.05),3)
hx=lambda c:'#%02X%02X%02X'%tuple(c[:3])
for r in json.load(open(sys.argv[1]+'/rows.json')):
    im=Image.open(r['file']).convert('RGB'); x,e,d=r['x'],r['edge'],r['dir']
    far=im.getpixel((x,e+d*40)); inside=im.getpixel((x,e-d*6)); line=im.getpixel((x,e))
    outs=' '.join('%d:%s/%.3f'%(k,hx(im.getpixel((x,e+d*k))),ratio(im.getpixel((x,e+d*k)),far)) for k in (1,2,4,8,12,16,24))
    print(r['w'],r['scheme'],r['label'],'| over card' if r.get('overCard') else '| '+str(r.get('under','')), '| ground 40px away',hx(far),'| thing',hx(inside),'| edge line',hx(line),'line/ground',ratio(line,far),'| outside:',outs)
