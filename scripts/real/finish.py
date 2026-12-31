# Last step for all lines: takes the winter haze out of the satellite colours, copies the sections into the game and writes
# js/data/real/lines.js, the routes themselves. Names of stations in Hindi and the language of the state, sizes and texts are kept here.
import json,os,sys,base64,io,glob,numpy as np;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from scipy.ndimage import gaussian_filter,map_coordinates
ROOT=sys.argv[1] if len(sys.argv)>1 else '../../www/';TONE='notone' not in sys.argv
G='gur';N={ # name on the map: (id, name, Hindi, regional, size, lines)
 'Amritsar Junction':('ASR','Amritsar Jn','अमृतसर जं.','ਅੰਮ੍ਰਿਤਸਰ ਜੰ.','major',6),'Manawala':('MOW','Manawala','मानांवाला','ਮਾਨਾਂਵਾਲਾ','halt',3),'Jandiala':('JNL','Jandiala','जंडियाला','ਜੰਡਿਆਲਾ','small',4),'Tangra':('TRA','Tangra','टांगरा','ਟਾਂਗਰਾ','halt',2),'Butari':('BTR','Butari','बुटारी','ਬੁਟਾਰੀ','halt',3),'Baba Bakala Raiya':('BBKR','Baba Bakala Raya','बाबा बकाला रईया','ਬਾਬਾ ਬਕਾਲਾ ਰਈਆ','halt',2),'Beas Junction':('BEAS','Beas','ब्यास','ਬਿਆਸ','medium',5),'Dhilwan':('DIW','Dhilwan','ढिलवां','ਢਿਲਵਾਂ','halt',3),'Ramidi':('RMD','Ramidi','रमीदी','ਰਮੀਦੀ','halt',2),'Hamira':('HMR','Hamira','हमीरा','ਹਮੀਰਾ','small',3),'Kartarpur':('KRE','Kartarpur','करतारपुर','ਕਰਤਾਰਪੁਰ','small',4),'Suranussi':('SRX','Suranussi','सुरानुस्सी','ਸੁਰਾਨੁੱਸੀ','small',3),'Jalandhar City Junction':('JRC','Jalandhar City','जालंधर सिटी','ਜਲੰਧਰ ਸਿਟੀ','major',5),
 'Jaipur Junction':('JP','Jaipur Jn','जयपुर जं.','जयपुर जंक्शन','major',6),'Kanakpura':('KKU','Kanakpura','कनकपुरा','कनकपुरा','small',4),'Bindayaka':('BDYK','Bindayaka','बिंदायका','बिंदायका','halt',3),'Dhanakya':('DNK','Dhanakya','धानक्या','धानक्या','halt',3),'Sheo Singh Pura':('SSPA','Sheo Singh Pura','श्योसिंहपुरा','श्योसिंहपुरा','halt',2),'Bobas':('BOBS','Bobas','बोबास','बोबास','halt',3),'AsaIpur Jobner':('JOB','Asalpur Jobner','आसलपुर जोबनेर','आसलपुर जोबनेर','small',4),'Dhinda':('DNDA','Dhinda','ढींढा','ढींढा','halt',2),'Hirnoda':('HDA','Hirnoda','हिरनोदा','हिरनोदा','halt',3),'Phulera Junction':('FL','Phulera Jn','फुलेरा जं.','फुलेरा जंक्शन','medium',6),
 'Pune Junction':('PUNE','Pune Jn','पुणे जं.','पुणे जंक्शन','major',6),'Shivajinagar':('SVJR','Shivajinagar','शिवाजीनगर','शिवाजीनगर','small',3),'Dapodi':('DAPD','Dapodi','दापोडी','दापोडी','halt',2),'Kasarwadi':('KSWD','Kasarwadi','कासारवाडी','कासारवाडी','halt',2),'Pimpri':('PMP','Pimpri','पिंपरी','पिंपरी','halt',2),'Chinchwad':('CCH','Chinchwad','चिंचवड','चिंचवड','small',4),'Akurdi Railway Station':('AKRD','Akurdi','आकुर्डी','आकुर्डी','halt',2),'Dehu Road':('DEHR','Dehu Road','देहू रोड','देहू रोड','halt',3),'Begdewadi':('BGWI','Begdewadi','बेगडेवाडी','बेगडेवाडी','halt',2),'Ghorawadi':('GRWD','Ghorawadi','घोरावाडी','घोरावाडी','halt',2),'Talegaon':('TGN','Talegaon','तलेगांव','तळेगाव','small',4),'Vadgaon':('VDN','Vadgaon','वडगांव','वडगाव','halt',2),'Kanhe':('KNHE','Kanhe','कान्हे','कान्हे','halt',2),'Kamshet':('KMST','Kamshet','कामशेत','कामशेत','small',3),'Malavli':('MVL','Malavli','मलवली','मळवली','halt',2),'Lonavala':('LNL','Lonavala','लोनावला','लोणावळा','medium',5),'Khandala':('KAD','Khandala','खंडाला','खंडाळा','halt',2),'Palasdhari':('PDI','Palasdhari','पलसदरी','पळसदरी','halt',2),'Karjat':('KJT','Karjat','कर्जत','कर्जत','medium',5),
 'Ratnagiri':('RN','Ratnagiri','रत्नागिरी','रत्नागिरी','medium',4),'Nivasar':('NIV','Nivasar','निवसर','निवसर','small',3),'Adavali':('ADVI','Adavali','आडवली','आडवली','small',3),'Veravali':('VRVL','Veravali','वेरवली','वेरवली','halt',2),'Vilavade':('VID','Vilavade','विलवडे','विलवडे','small',3),'Saundal':('SNDL','Saundal','सौंदल','सौंदल','halt',2),'Rajapur Road':('RAJP','Rajapur Road','राजापुर रोड','राजापूर रोड','small',3),'Kharepatan Road':('KRPN','Kharepatan Road','खारेपाटन रोड','खारेपाटण रोड','halt',2),'Vaibhavwadi Road':('VBW','Vaibhavwadi Road','वैभववाड़ी रोड','वैभववाडी रोड','small',3),'Achirne':('ACRN','Achirne','अचिर्णे','अचिर्णे','halt',2),'Nandgaon Road':('NAN','Nandgaon Road','नांदगांव रोड','नांदगाव रोड','small',3),'Kankavali':('KKW','Kankavli','कणकवली','कणकवली','medium',3),'Sindhudurg':('SNDD','Sindhudurg','सिंधुदुर्ग','सिंधुदुर्ग','small',3),'Kudal':('KUDL','Kudal','कुडाल','कुडाळ','small',3),'Zarap':('ZARP','Zarap','झाराप','झाराप','small',3),'Sawantwadi Road':('SWV','Sawantwadi Road','सावंतवाडी रोड','सावंतवाडी रोड','medium',4),
 'Prayagraj Junction':('PRYJ','Prayagraj Jn','प्रयागराज जं.','प्रयागराज जंक्शन','major',6),'Naini Junction':('NYN','Naini Jn','नैनी जं.','नैनी जंक्शन','medium',5),'Allahabad Chheoki Junction':('PCOI','Prayagraj Chheoki','प्रयागराज छिवकी','प्रयागराज छिवकी','small',4),'Karchana':('KCN','Karchana','करछना','करछना','halt',3),'Bheerpur':('BEP','Bheerpur','भीरपुर','भीरपुर','halt',3),'Meja Road':('MJA','Meja Road','मेजा रोड','मेजा रोड','small',4),'Unchdih':('UND','Unchdih','ऊंचडीह','ऊंचडीह','halt',2),'Manda Road':('MNF','Manda Road','मांडा रोड','मांडा रोड','halt',3),'Jigna':('JIA','Jigna','जिगना','जिगना','halt',3),'Gaipura':('GAE','Gaipura','गैपुरा','गैपुरा','halt',3),'Birohe':('BIRH','Birohe','बिरोही','बिरोही','halt',2),'Vindhyachal Railroad Station':('BDL','Vindhyachal','विंध्याचल','विंध्याचल','small',4),'Mirzapur Railway Station':('MZP','Mirzapur','मिर्ज़ापुर','मिर्ज़ापुर','medium',5),'Jhingura':('JHG','Jhingura','झिंगुरा','झिंगुरा','halt',3),'Pahara':('PRE','Pahara','पहाड़ा','पहाड़ा','halt',3),'Dagmagpur':('DAP','Dagmagpur','डगमगपुर','डगमगपुर','halt',2),'Chunar Junction':('CAR','Chunar Jn','चुनार जं.','चुनार जंक्शन','medium',5),'Kailahat':('KYT','Kailahat','कैलहट','कैलहट','halt',3),'Ahraura Road':('ARW','Ahraura Road','अहरौरा रोड','अहरौरा रोड','halt',3),'Jeonathpur':('JEP','Jeonathpur','जिवनाथपुर','जिवनाथपुर','halt',3),'Deen Dayal Upadhyaya Junction':('DDU','Pt. DDU Jn','पं. दीनदयाल उपाध्याय जं.','पं. दीनदयाल उपाध्याय जंक्शन','major',6),
 'Madhubani':('MBI','Madhubani','मधुबनी','मधुबनी','medium',3),'Pandaul':('PDW','Pandaul','पंडौल','पंडौल','small',3),'Ugna':('UGNA','Ugna Halt','उगना हॉल्ट','उगना हॉल्ट','halt',2),'Sakri Junction':('SKI','Sakri Jn','सकरी जं.','सकरी जंक्शन','medium',4),'Shaheed Suraj Narayan Singh Halt':('SSNS','Shaheed Suraj Narayan Singh','शहीद सूरज नारायण सिंह हॉल्ट','शहीद सूरज नारायण सिंह हॉल्ट','halt',2),'Tarsarai':('TRS','Tarsarai','तारसराय','तारसराय','halt',3),'Bijuli':('BJIH','Bijuli Halt','बिजुली हॉल्ट','बिजुली हॉल्ट','halt',2),'Kakarghatti':('KKHT','Kakarghatti','काकरघाटी','काकरघाटी','small',3),'Darbhanga Junction':('DBG','Darbhanga Jn','दरभंगा जं.','दरभंगा जंक्शन','major',6),'Laheriasarai':('LSI','Laheria Sarai','लहेरिया सराय','लहेरिया सराय','medium',3),'Thalwara':('TLWA','Thalwara','थलवारा','थलवारा','halt',2),'Haiaghat':('HYT','Haiaghat','हायाघाट','हायाघाट','small',3),'Rambhaddarpur':('RBZ','Rambhadrapur','रामभद्रपुर','रामभद्रपुर','small',4),'Kishanpur':('KSP','Kishanpur','किशनपुर','किशनपुर','small',3),'Muktapur':('MKPR','Muktapur','मुक्तापुर','मुक्तापुर','small',4),'Samastipur Junction':('SPJ','Samastipur Jn','समस्तीपुर जं.','समस्तीपुर जंक्शन','major',8),'Karpurigram':('KPGM','Karpurigram','कर्पूरीग्राम','कर्पूरीग्राम','small',4),'Khudiram Bose Pusa':('KRBP','Khudiram Bose Pusa','खुदीराम बोस पूसा','खुदीराम बोस पूसा','small',4),'Vishnupur Bathua Halt':('VBTH','Vishnupur Bathua','विष्णुपुर बथुआ','विष्णुपुर बथुआ','halt',2),'Dubaha':('DUBH','Dubaha','दुबहा','दुबहा','halt',3),'Dholi':('DOL','Dholi','ढोली','ढोली','small',4),'Siho':('SIHO','Siho','सीहो','सीहो','halt',3),'Silaut':('SLT','Silaut','सिलौत','सिलौत','small',4),'Narayanpur Anant':('NRPA','Narayanpur Anant','नारायणपुर अनंत','नारायणपुर अनंत','small',4),'Muzaffarpur Junction':('MFP','Muzaffarpur Jn','मुजफ्फरपुर जं.','मुजफ्फरपुर जंक्शन','major',8),'Ram Dayalu Nagar':('RD','Ram Dayalu Nagar','रामदयालु नगर','रामदयालु नगर','small',4),'Turki':('TUR','Turki','तुर्की','तुर्की','small',4),'Kurhani':('KHI','Kurhani','कुढ़नी','कुढ़नी','small',4),'Goraul':('GRL','Goraul','गोरौल','गोरौल','small',4),'Bennipatti Pirapur':('BNPT','Benipatti Pirapur','बेनीपट्टी पीरापुर','बेनीपट्टी पीरापुर','halt',2),'Bhagwanpur':('BNR','Bhagwanpur','भगवानपुर','भगवानपुर','small',4),'Bithauli':('BTHL','Bithauli','बिठौली','बिठौली','halt',2),'Sarai':('SAI','Sarai','सराय','सराय','small',4),'Ghoswar Junction':('GWH','Ghoswar','घोसवर','घोसवर','small',3),'Hajipur Junction':('HJP','Hajipur Jn','हाजीपुर जं.','हाजीपुर जंक्शन','major',7),'Sonpur Junction':('SEE','Sonpur Jn','सोनपुर जं.','सोनपुर जंक्शन','major',8),'Bharpura Pahleza Ghat Junction':('BPGJ','Bharpura Pahleja Ghat','भरपुरा पहलेजाघाट','भरपुरा पहलेजाघाट','small',3),'Digha Bridge Halt':('DGBH','Digha Bridge Halt','दीघा ब्रिज हॉल्ट','दीघा ब्रिज हॉल्ट','halt',2),'Patliputra':('PPTA','Patliputra Jn','पाटलिपुत्र जं.','पाटलिपुत्र जंक्शन','medium',5),'Phulwari Sharif':('PWS','Phulwari Sharif','फुलवारी शरीफ','फुलवारी शरीफ','small',4),'Sachiwalaya':('SCY','Sachiwalay Halt','सचिवालय हॉल्ट','सचिवालय हॉल्ट','halt',2),'Patna Junction':('PNBE','Patna Jn','पटना जं.','पटना जंक्शन','major',10),
 'Shri Mata Vaishno Devi Katra':('SVDK','Vaishno Devi Katra','श्री माता वैष्णो देवी कटरा','श्री माता वैष्णो देवी कटरा','medium',4),'Reasi Road':('REAS','Reasi','रियासी','रियासी','halt',2),'Bakkal':('BKKL','Bakkal','बक्कल','बक्कल','halt',2),'Dugga':('DUGA','Dugga','दुग्गा','दुग्गा','halt',2)}
R={
 'punjab':dict(id='r_punjab',name='Punjab: Amritsar to Jalandhar',a='Amritsar Jn',b='Jalandhar City',region='punjab',v=130,double=1,style='sikh',script='gur',state='Punjab',dif='Easy',weather='clear',time=9,desc='The main line as it runs: wheat and mustard as the satellite saw them, the towns along the Grand Trunk Road and the long bridge over the Beas.',icons=[('harmandir',31.6200,74.8765)]),
 'rajasthan':dict(id='r_rajasthan',name='Rajasthan: Jaipur to Phulera',a='Jaipur Jn',b='Phulera Jn',region='rajasthan',v=110,double=1,style='rajput',script='dev',state='Rajasthan',dif='Medium',weather='clear',time=9,desc='Out of the pink city past its works and marble yards into the dry fields and thorn country towards the Sambhar lake.'),
 'ghats':dict(id='r_ghats',name='Western Ghats: Pune to Karjat',a='Pune Jn',b='Karjat',region='ghats',biomes=[dict(s=0,region='deccan',blend=1000),dict(s=62000,region='ghats',blend=4000)],v=110,double=1,hilly=1,style='stone',script='dev',state='Maharashtra',dif='Hard',weather='clear',time=9,ghat=(67600,88500),desc='Through Pimpri-Chinchwad and its factories to Lonavala, then down the Bhor Ghat at 1 in 37 through eighteen tunnels.'),
 'bhor':dict(id='bhor',name='Bhor Ghat: Karjat to Lonavala',a='Karjat',b='Lonavala',region='ghats',v=100,double=1,hilly=1,style='konkan',script='dev',state='Maharashtra',dif='Hard',weather='clear',time=9,ghat=(7800,28500),bankers=[6700,29400],desc='The climb: 1 in 37 with banking engines through eighteen tunnels from the Ulhas valley up to Khandala and Lonavala.'),
 'konkan':dict(id='r_konkan',name='Konkan: Ratnagiri to Sawantwadi',a='Ratnagiri',b='Sawantwadi Road',region='konkan',v=110,tv=100,hilly=1,style='konkan',script='dev',state='Maharashtra',dif='Medium',weather='clear',time=9.5,desc='The Konkan Railway: thirty tunnels, thirty-four bridges, red laterite cuttings and cashew hills over 160 km of single line.'),
 'gangetic':dict(id='r_gangetic',name='Ganga plain: Prayagraj to DDU',a='Prayagraj Jn',b='Pt. DDU Jn',region='gangetic',v=130,double=1,style='mughal',script='dev',state='Uttar Pradesh',dif='Easy',weather='clear',time=9,desc='Over the old Yamuna bridge at Naini, then along the Ganga past Vindhyachal, Mirzapur and Chunar on one of the busiest lines of India.'),
 'mithila':dict(id='r_mithila',name='Mithila: Madhubani to Samastipur',a='Madhubani',b='Samastipur Jn',region='gangetic',works='bihar',light=.082,rich=.72,town=.58,v=100,lines=8,style='brick',script='dev',state='Bihar',dif='Easy',weather='clear',time=9,desc='Out of Madhubani between its ponds, through Sakri to Darbhanga with its great tanks, over the Kamla, Bagmati and Burhi Gandak to Samastipur. Here the engine changes ends for Patna, as on the real Jaynagar Intercity.'),
 'tirhut':dict(id='r_tirhut',name='Tirhut: Samastipur to Patna',a='Samastipur Jn',b='Patna Jn',region='gangetic',works='bihar',light=.082,rich=.72,town=.58,v=110,double=1,style='brick',script='dev',state='Bihar',dif='Medium',weather='clear',time=10,add=[('Turki',66770)],icons=[('golghar',25.6207,85.1394)],desc='The way of the Jaynagar Intercity: litchi country round Muzaffarpur, the Gandak bridges between Hajipur and Sonpur, and the long Digha-Sonpur bridge over the Ganga with the road on top, then Patliputra and Patna.'),
 'kashmir':dict(id='r_kashmir',name='Kashmir line: Katra to the Chenab Bridge',a='Vaishno Devi Katra',b='Dugga',region='himalaya',v=85,tv=85,hilly=1,style='pahari',script='dev',state='Jammu and Kashmir',dif='Medium',weather='clear',time=10,desc='The newest line in the mountains: the cable-stayed Anji Khad Bridge, long tunnels, and the Chenab Bridge, the highest railway arch in the world.')}
# read off the satellite picture, station by station: side 1 = the building stands on the right of the line, fobs = number of footbridges,
# open 1 = plain platform roofs, no arched hall
MORE={'MBI':dict(side=1,fobs=1),'PDW':dict(side=1),'SKI':dict(side=1,fobs=1),'KKHT':dict(side=1),'DBG':dict(side=1,fobs=2,open=1),'LSI':dict(fobs=1),'HYT':dict(side=1),'RBZ':dict(side=1),'KSP':dict(side=1),
 'SPJ':dict(fobs=3,open=1),'KRBP':dict(side=1),'DOL':dict(side=1),'MFP':dict(side=1,fobs=3,open=1),'TUR':dict(side=1),'KHI':dict(side=1),'GRL':dict(side=1),'BNR':dict(side=1),'SAI':dict(side=1),'HJP':dict(fobs=3,open=1),'SEE':dict(side=1,fobs=2,open=1),'PPTA':dict(fobs=2),'PWS':dict(side=1),'PNBE':dict(fobs=3,open=1)}
DRAWN=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'drawn.json')))
def tone(line):
    import mgrs,gzip;from make_lines import LINES
    la=[q[0] for q in LINES[line]['way']];lo=[q[1] for q in LINES[line]['way']];LA0,LO0=round((min(la)+max(la))/2,3),round((min(lo)+max(lo))/2,3);KX=np.cos(np.radians(LA0))*111320;MG=mgrs.MGRS()
    D={int(f.split('/s')[-1][:-5]):json.load(open(f)) for f in glob.glob(f'work/{line}/out/s*.json')};im={}
    for k,d in D.items():
        a=(np.asarray(Image.open(io.BytesIO(base64.b64decode(d['sat']))).convert('RGB'))/255.)**2;cv=np.frombuffer(gzip.decompress(base64.b64decode(d['c'])),np.uint8).reshape(-1,192,192)
        for i,q in enumerate(d['sq']):
            code=np.empty((24,24),object)
            for r in range(24):
                for c in range(24): code[r,c]=MG.toMGRS(LA0-(q[1]*3840+r*160+80)/110650,LO0+(q[0]*3840+c*160+80)/KX,MGRSPrecision=0)
            im[(q[0],q[1])]=(a[i*384:(i+1)*384],np.kron(cv[i],np.ones((2,2),np.uint8)),code)
    A0=min(q[0] for q in im);A1=max(q[0] for q in im);B0=min(q[1] for q in im);B1=max(q[1] for q in im);W=(A1-A0+1)*6;H=(B1-B0+1)*6;codes=sorted({c for v in im.values() for c in v[2].ravel()});cap={'rajasthan':.75}.get(line,.96);haze={};out={}
    # every picture (each with its own day and its own haze) is cleaned for itself
    for co in codes:
        dk=np.zeros((H,W,3));ok=np.zeros((H,W))
        for (a,b),(p,cv,code) in im.items():
            for r in range(6):
                for c in range(6):
                    m=np.kron(code[r*4:(r+1)*4,c*4:(c+1)*4]==co,np.ones((16,16),bool));t=p[r*64:(r+1)*64,c*64:(c+1)*64][m];t=t[t.sum(1)>.02]
                    if len(t)>900: dk[(b-B0)*6+r,(a-A0)*6+c]=np.percentile(t,1.5,axis=0);ok[(b-B0)*6+r,(a-A0)*6+c]=1
        if not ok.any(): continue
        f=gaussian_filter(ok,3)+1e-6;h=np.stack([gaussian_filter(dk[...,e]*ok,3)/f for e in range(3)],-1)*cap;far_=f<.02;h[far_]=dk[ok>0].mean(0)*cap;h[...,1]=np.minimum(h[...,1],(h[...,0]+h[...,2])/2);haze[co]=(h,dk[ok>0].mean(0)*cap) # green land is never dark in green: its haze is judged by red and blue
    pool={co:[] for co in haze}
    for (a,b),(p,cv,code) in im.items():
        yy,xx=np.meshgrid((b-B0)*6+(np.arange(384)+.5)/64-.5,(a-A0)*6+(np.arange(384)+.5)/64-.5,indexing='ij');o=np.zeros_like(p);M=np.zeros((384,384),int)-1
        for n,co in enumerate(codes):
            if co not in haze: continue
            m=np.kron(code==co,np.ones((16,16),bool))
            if not m.any(): continue
            h=np.stack([map_coordinates(haze[co][0][...,e],[yy[m],xx[m]],order=1,mode='nearest') for e in range(3)],-1);o[m]=np.clip((p[m]-h)/(1-h),0,1);good=m&(p.sum(-1)>.02)&(cv==4);pool[co].append(o[good][::37]);M[m]=n
        o[p.sum(-1)<=.02]=-1;out[(a,b)]=(o,M,cv)
    med={co:np.median(np.concatenate(v),0) for co,v in pool.items() if v and sum(map(len,v))>300};n={co:sum(map(len,pool[co])) for co in med};ref=sum(med[c]*n[c] for c in med)/sum(n.values()) if med else np.ones(3)
    W3=np.array([.3,.59,.11]);G={}
    for c in med: l=float(np.clip((ref@W3)/max(med[c]@W3,.01),.5,2.2));G[c]=np.clip(ref/np.maximum(med[c],.01),l*.9,l*1.1) # days are matched in brightness, hardly in colour
    mean={}
    for q,(o,M,cv) in out.items():
        for i,co in enumerate(codes):
            if co in G: m=(M==i)&(o[...,0]>=0);o[m]*=G[co]
        for k in np.unique(cv): v=o[(cv==k)&(o[...,0]>=0)];mean.setdefault(int(k),[]).append(v[::53]) if len(v) else None
    mean={k:np.median(np.concatenate(v),0) for k,v in mean.items()};lost=0
    for q,(o,M,cv) in out.items():
        bad=o[...,0]<0;lost+=int(bad.sum())
        if bad.any():
            for k in np.unique(cv[bad]): o[bad&(cv==k)]=mean.get(int(k),ref)
    lum=np.concatenate([o[::16,::16].reshape(-1,3) for o,_,_ in out.values()])@[.3,.59,.11];g=float(np.clip(R[line].get('light',.2 if line=='rajasthan' else .115)/np.median(lum),.22,2.6));print(line,'pictures',{c:(haze[c][1].round(2).tolist(),med.get(c,np.zeros(3)).round(3).tolist()) for c in haze},'lost',lost,'gain',round(g,2))
    for k,d in D.items(): # bare soil is brown, never pink
        a=np.concatenate([out[tuple(q)][0] for q in d['sq']]);tw=(np.concatenate([out[tuple(q)][2] for q in d['sq']])==5)[...,None];a=np.where(tw,a*R[line].get('town',1),a);so=a[...,0]>=a[...,1]*.98;a[...,1]=np.where(so,np.maximum(a[...,1],.81*a[...,0]),a[...,1]);a[...,2]=np.where(so,np.minimum(a[...,2],.8*a[...,1]),a[...,2]);a=a*g/.4;m=(a@np.array([.3,.59,.11]))[...,None];a=np.clip(m+(a-m)*R[line].get('rich',1),0,1);b=io.BytesIO();Image.fromarray(np.round(np.sqrt(np.clip(a,0,1))*255).astype(np.uint8)).save(b,'WEBP',quality=74,method=6);d['sat']=base64.b64encode(b.getvalue()).decode()
    L=json.load(open(f'work/{line}/out/line.json'));a=(np.asarray(Image.open(io.BytesIO(base64.b64decode(L['far']['sat']))).convert('RGB'))/255.)**2;h=np.mean([v[1] for v in haze.values()],0);h[1]=min(h[1],(h[0]+h[2])/2);miss=a.sum(-1)<.02;a=np.clip((a-h)/(1-h),0,1);a[miss]=np.median(a[~miss],0);so=a[...,0]>=a[...,1]*.98;a[...,1]=np.where(so,np.maximum(a[...,1],.81*a[...,0]),a[...,1]);a[...,2]=np.where(so,np.minimum(a[...,2],.8*a[...,1]),a[...,2]);a=a*g/.4;m=(a@np.array([.3,.59,.11]))[...,None];a=np.clip(m+(a-m)*R[line].get('rich',1),0,1);b=io.BytesIO();Image.fromarray(np.round(np.sqrt(np.clip(a,0,1))*255).astype(np.uint8)).save(b,'WEBP',quality=70,method=6);L['far']['sat']=base64.b64encode(b.getvalue()).decode()
    o=ROOT+f"assets/real/{R[line]['id']}/";os.makedirs(o,exist_ok=True);n=0
    for k,d in D.items(): t=json.dumps(d,separators=(',',':'),ensure_ascii=False);open(o+f's{k}.json','w').write(t);n+=len(t)
    t=json.dumps(L,separators=(',',':'));open(o+'line.json','w').write(t);print('  ',len(D),'sections of',L['n'],'MB',round((n+len(t))/1e6,1))
def LINES_LL(line,X,Z,s):
    from make_lines import LINES;la=[q[0] for q in LINES[line]['way']];lo=[q[1] for q in LINES[line]['way']];LA0,LO0=round((min(la)+max(la))/2,3),round((min(lo)+max(lo))/2,3);i=int(s/10);return float(LA0-Z[i]/110650),float(LO0+X[i]/(np.cos(np.radians(LA0))*111320))
def esc(v): return json.dumps(v,ensure_ascii=False)
def route(line):
    c=R[line];J=json.load(open(f'work/{line}/line.json'));Z=np.load(f'work/{line}/line.npz');S,y,raw=Z['S'],Z['y'],Z['raw'];n=len(S);st=[];lat0=None
    sec=[json.load(open(f)) for f in glob.glob(f'work/{line}/out/s*.json')];X,Zz=Z['X'],Z['Z']
    J['st']+=[dict(name=a,s=m,off=0,lat=round(LINES_LL(line,X,Zz,m)[0],5),lon=round(LINES_LL(line,X,Zz,m)[1],5)) for a,m in c.get('add',[])];J['st'].sort(key=lambda q:q['s']) # stations the map does not know
    for q in J['st']:
        if q['name'] not in N or (line=='kashmir' and q['s']>39500): continue
        i,nm,hi,rg,sz,nl=N[q['name']]
        if not c.get('double'): nl=min(nl,c.get('lines',4))
        pl=dict(major=600,medium=540,small=440,halt=360)[sz];s=min(max(q['s'],pl/2+(650 if not st else 0)),S[-1]-pl/2-60);
        if any(a-60<s+pl/2 and b+60>s-pl/2 for a,b in J['tun']): pl=280
        if i=='REAS': s+=30;pl=230 # its platforms begin behind the Anji Khad bridge, the building stays where it is
        st.append(dict(id=i,name=nm,hi=hi,reg=rg,script=c['script'],s=int(s),size=sz,nLines=nl,platLen=pl,style=c['style'],state=c['state'],lat=q['lat'],lon=q['lon'],**(MORE.get(i,{}) if 'works' in c else {}),**(dict(side=1) if i=='SPJ' and line=='tirhut' else {}),**(dict(bx=-30) if i=='REAS' else {})))
    br=[]
    def dep(a,b): m=(S>=a-15)&(S<=b+15);return float(np.clip((y[m]-raw[m]).max(),4.5,340))
    for a,b in J['bri']:
        L=max(b-a,14);d=dep(a,b);t='girder' if L<140 or L>140 and c['region'] in('punjab',) and L<200 else 'truss';
        if c.get('hilly'): t='viaduct' if d>9 or L>60 else 'girder'
        nm=None
        if line=='kashmir' and 20700<a<21000: t,nm='anji','Anji Khad Bridge'
        if line=='kashmir' and 27500<a<28500: t,nm='chenab','Chenab Bridge'
        if line=='gangetic' and 4000<a<4500: nm='Old Naini Bridge'
        if line=='punjab' and 45000<a<46000: nm='Beas Bridge'
        if line=='tirhut' and 117000<a<118500: nm='Digha-Sonpur Bridge'
        if line=='tirhut' and 109000<a<109500: nm='Gandak Bridge'
        if line=='mithila' and 73000<a<74000: nm='Burhi Gandak Bridge'
        if line=='mithila' and 51000<a<52000: nm='Bagmati Bridge'
        if line=='mithila' and 73000<a<74000: t='truss';a-=25;b+=25;L=b-a
        if line=='mithila' and 57000<a<57500: t='girder'
        if line=='tirhut' and 122000<a<124000: t='viaduct'
        if line=='tirhut' and 117000<a<118500: t='doubledeck'
        if t=='chenab': # an ordinary viaduct comes before the great bridge; arch = crown of the arch, set so that both feet stand on the rock (www/js/world/chenab.js)
            w=28736;br+=[dict(s=a+(w-a)*(i+.5)/2,len=(w-a)/2,type='viaduct',depth=round(dep(a+(w-a)*i/2,a+(w-a)*(i+1)/2),1),more=1) for i in (0,1)];a=w;L=b-a;br.append(dict(s=round((a+b)/2),len=int(L),type=t,arch=29152,depth=round(d,1),name=nm));continue
        # a very long bridge is built in lengths, or it would not stand there until its middle comes near
        k=max(1,round(L/492)) if t in('doubledeck','viaduct') and L>800 else 1
        for i in range(k): br.append(dict(s=round(a+L*(i+.5)/k,2) if k>1 else round((a+b)/2),len=round(L/k,2) if k>1 else int(L),type=t,depth=round(dep(a+L*i/k,a+L*(i+1)/k) if k>1 else d,1),**({'more':1} if i<k-1 else {}),**({'name':nm} if nm and i==0 else {})))
    for a,b in J['fill']:
        if not any(abs(q['s']-(a+b)/2)<q['len']/2+(b-a)/2+20 for q in br): br.append(dict(s=round((a+b)/2),len=int(b-a+24),type='archviaduct' if c['region']!='himalaya' else 'viaduct',depth=round(dep(a,b),1)))
    br=[b for b in br if not any(t[0]-4<b['s']<t[1]+4 for t in J['tun'])]
    for b in br:
        for t in J['tun']:
            if b['s']<t[0]<b['s']+b['len']/2: e=b['s']-b['len']/2;b['len']=int(t[0]-1-e);b['s']=round(e+b['len']/2)
            if b['s']-b['len']/2<t[1]<b['s']: e=b['s']+b['len']/2;b['len']=int(e-t[1]-1);b['s']=round(e-b['len']/2)
    br=sorted([b for b in br if b['len']>8],key=lambda b:b['s']);tun=[dict(s0=a,s1=b) for a,b in J['tun'] if b-a>30]
    lim=[]
    if 'ghat' in c: lim.append(dict(s0=c['ghat'][0],s1=c['ghat'][1],v=60))
    for a,b,r in J['slow']:
        v=int(4.35*max(1,r-67)**.5//5*5)
        if v<c['v']-5 and not any(l['s0']<a and l['s1']>b and l['v']<=v for l in lim): lim.append(dict(s0=max(0,a-30),s1=b+30,v=max(30,v)))
    lim.sort(key=lambda l:l['s0']);m=[]
    for l in lim:
        if m and l['s0']-m[-1]['s1']<260 and m[-1]['v']==l['v']: m[-1]['s1']=max(m[-1]['s1'],l['s1'])
        else: m.append(l)
    lc={}
    for d in sec:
        for s,k,how,x,z,a in d['cross']:
            if how or k>3 or s<900 or s>S[-1]-900: continue
            if any(t['s0']-120<s<t['s1']+120 for t in tun) or any(abs(s-b['s'])<b['len']/2+70 for b in br) or any(q['s']-q['platLen']/2-430<s<q['s']+q['platLen']/2+150 for q in st): continue
            if any(abs(s-int(o))<(260 if k<3 else 900) for o in lc): continue
            h=np.interp(s,S,Z['h'])
            if abs(np.sin(a-h))<.42: continue
            lc[int(s)]=dict(k=k,a=a)
    under=sorted((int(s),k,a) for d in sec for s,k,how,x,z,a in d['cross'] if how==1) # a road that goes below the line where the map has no bridge of the railway: a small one
    for s,k,a in under:
        if s<600 or s>S[-1]-600 or any(t['s0']-60<s<t['s1']+60 for t in tun) or any(abs(s-o)<60 for o in lc) or any(q['s']-q['platLen']/2-430<s<q['s']+q['platLen']/2+430 for q in st): continue
        w=int(np.ceil([9,8,7,6.5,6.5][k]/max(.45,abs(np.sin(a-np.interp(s,S,Z['h']))))))
        if any(abs(s-b['s'])<b['len']/2-3 for b in br): continue
        n=next((b for b in br if abs(s-b['s'])<b['len']/2+w+5),None)
        if n and n.get('road'): e0=min(n['s']-n['len']/2,s-w);e1=max(n['s']+n['len']/2,s+w);n['s']=round((e0+e1)/2);n['len']=int(e1-e0)
        elif not n: br.append(dict(s=s,len=2*w,type='girder',depth=5.6,road=1))
    # a road at a bridge of the railway goes below it, whatever the map says of its level; one that meets the line without gates gets a small
    # subway, as the railway builds them now. Not in stations, tunnels, or right beside a gate or another bridge
    for s,k,a in sorted((int(s),k,a) for d in sec for s,k,how,x,z,a in d['cross'] if how==0):
        w=int(np.ceil([9,8,7,6.5,6.5][k]/max(.45,abs(np.sin(a-np.interp(s,S,Z['h'])))))) 
        on=next((b for b in br if abs(s-b['s'])<b['len']/2+3),None)
        if on:
            if on['len']<=60: e0=min(on['s']-on['len']/2,s-w);e1=max(on['s']+on['len']/2,s+w);on.update(s=round((e0+e1)/2),len=int(e1-e0),depth=max(on['depth'],5.6),road=1)
            continue
        if s<600 or s>S[-1]-600 or any(abs(s-o)<14 for o in lc) or any(t['s0']-60<s<t['s1']+60 for t in tun) or any(abs(s-o)<75 for o in lc) or any(q['s']-q['platLen']/2-430<s<q['s']+q['platLen']/2+200 for q in st): continue
        n=next((b for b in br if abs(s-b['s'])<b['len']/2+w+12),None)
        if n and n.get('road'): e0=min(n['s']-n['len']/2,s-w);e1=max(n['s']+n['len']/2,s+w);n['s']=round((e0+e1)/2);n['len']=int(e1-e0)
        elif not n: br.append(dict(s=s,len=2*w,type='girder',depth=5.6,road=1))
    br.sort(key=lambda b:b['s'])
    la=[q[0] for q in __import__('make_lines').LINES[line]['way']];lo=[q[1] for q in __import__('make_lines').LINES[line]['way']];LA0,LO0=round((min(la)+max(la))/2,3),round((min(lo)+max(lo))/2,3);KX=np.cos(np.radians(LA0))*111320
    ic=[dict(kind=k,x=round((o-LO0)*KX),z=round(-(a-LA0)*110650)) for k,a,o in c.get('icons',[])]
    ic+=[dict(kind=k,x=round((o-LO0)*KX),z=round(-(a-LA0)*110650),a=round(float(np.radians(t)),3),**{'kiln':dict(r=66),'stupa':dict(r=62),'assembly':dict(r=175),'airport':dict(l=2140)}[k]) for k,a,o,t in DRAWN.get(line,[])]
    L=int((len(S[::2])-1)*20);o=dict(id=c['id'],name=c['name'],region=c['region'],**({'biomes':c['biomes']} if 'biomes' in c else {}),real=c['id'],**{'from':c['a'],'to':c['b']},electrified=True,double=bool(c.get('double')),hilly=bool(c.get('hilly')),lineSpeed=c['v'],**({'works':c['works']} if 'works' in c else {}),**({'tunnelV':c['tv']} if 'tv' in c else {}),unlock=dict(rank=0),desc=c['desc'],difficulty=c['dif'],weather=c['weather'],time=c['time'],segs=[[L,0]],grades=[[L,0]],stations=st,crossings=sorted(lc),lc=lc,bridges=br,tunnels=tun,limits=m,**({'bankers':c['bankers']} if 'bankers' in c else {}),roads=[],villages=[],landmarks=[],icons=ic)
    print(c['id'],'km',L/1000,'stations',len(st),'bridges',len(br),'tunnels',len(tun),'limits',len(m),'crossings',len(lc));return o
if __name__=='__main__':
    only=[a for a in sys.argv[2:] if a in R]
    if TONE:
        for l in only or R: tone(l)
    out=[route(l) for l in R if os.path.exists(f'work/{l}/line.json') and os.path.exists(f'work/{l}/out/line.json')]
    os.makedirs(ROOT+'js/data/real',exist_ok=True);open(ROOT+'js/data/real/lines.js','w').write("// Real lines from map data, written by scripts/real/finish.py: do not edit by hand. Track, tunnels, bridges, crossings and stations come from\n// OpenStreetMap through Overture Maps, levels from the Copernicus height model; the line itself and all the land round it are in assets/real/<id>.\nexport const REAL = {\n"+'\n'.join('  '+esc(o['id'])+': '+json.dumps(o,ensure_ascii=False,separators=(',',':'))+',' for o in out)+"\n};\n");print('lines.js',os.path.getsize(ROOT+'js/data/real/lines.js'))
