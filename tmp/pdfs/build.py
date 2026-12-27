import sys
sys.path.insert(0,'tmp/pdfs/lib')
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.utils import simpleSplit
urls=["https://www.pib.gov.in/Pressreleaseshare.aspx?PRID=2132330&lang=2&reg=48","https://www.iamai.in/sites/default/files/research/Kantar_%20IAMAI%20report_2024_.pdf#page=13","https://www.who.int/news-room/fact-sheets/detail/deafness-and-hearing-loss","https://www.pewresearch.org/internet/2020/07/28/parents-attitudes-and-experiences-related-to-digital-technology/","https://www.ancestry.com/c/ancestry-blog/family-history/ancestrys-surprising-heritage-survey","https://www.un.org/en/desa/international-migration-2020-highlights"]
sources=['NSO  /  Comprehensive Modular Survey, Telecom 2025','IAMAI & Kantar  /  Internet in India 2024','WHO  /  Deafness and hearing loss','Pew Research Center  /  Parenting and technology, 2020','OnePoll for Ancestry  /  U.S. heritage survey, 2018','UN DESA  /  International Migration 2020 Highlights']
rows="""18M|5|Distance makes timing difficult|In 2020, 18 million people born in India lived abroad. A grandparent and a grandchild may have little overlap in their waking hours.|Pair live video calls with voice replies. Track how often relatives reply within 24 hours after a missed call.
85.5%|0|A smartphone can be a family entry point|In 2025, 85.5% of Indian households had at least one smartphone. A household device may serve several people.|Let relatives join by invitation and switch profiles privately. Measure how many invited relatives complete their first call.
86.3%|0|Home internet leaves a gap|In 2025, 86.3% of Indian households had internet access at home. That leaves roughly one in seven without it. Access also says little about call quality.|Offer audio fallback and queue recordings offline. Track the share of interrupted uploads that eventually arrive.
98%|1|Indian languages belong in the first release|In 2024, 98% of internet users in India accessed content in an Indian language. Even occasional use counts in this figure.|Let people choose a language before joining a family. Compare invitation completion rates across languages.
57%|1|Relatives may prefer different languages|In urban India, 57% of internet users preferred Indian-language content in 2024. This narrower measure captures preference, while Point 4 measures use.|Keep the original voice and offer AI translation per listener. Ask bilingual testers to flag changes in meaning.
Over 25%|2|Voice messages need a readable version|Worldwide, more than a quarter of people over 60 experience disabling hearing loss. An audio-only family update can exclude a listener.|Show editable AI transcripts alongside recordings. Test whether older listeners can identify key details with captions enabled.
76%|3|Parents want control over who sees a post|Among U.S. parents who used social media but avoided posting about their children, 76% cited keeping others from accessing that information as a major reason.|Show the named recipients before sharing. Test whether parents can correctly identify everyone who will see a photo.
33%|4|Everyday details can disappear|About a third of respondents in a U.S. survey of 2,000 people could not say where both parents grew up. A photo alone may leave that question unanswered.|Let relatives add people, places and spoken context to photos. Measure how often a second relative adds a detail.
72%|4|A specific question can start a story|In the same survey, 72% wanted stories about their grandparents' youth. A concrete question gives both generations a role in the conversation.|Try a weekly prompt such as "What did you play after school?" Compare recorded replies with an open invitation to share.
80%|4|Give traditions a reason to return|Eight in ten respondents said they cared about their heritage. Interest alone cannot tell us whether families will maintain a digital archive.|Invite a family to record a festival recipe, then cook it together on video. Track how many revisit the recording within 30 days.""".splitlines()
c=Canvas('output/pdf/Apnaa.pdf',pagesize=(595,842))
c.setTitle('Apnaa | Why families need a digital home')
ink='#153E3B'; rust='#A33E20'
def t(x,y,s,size=10,font='Helvetica',color=ink):
 c.setFillColor(color);c.setFont(font,size);c.drawString(x,y,s)
def para(x,y,s,w,size=10.6,color=ink):
 for line in simpleSplit(s,'Helvetica',size,w):
  t(x,y,line,size,'Helvetica',color);y-=13
 return y
for page in range(2):
 c.setFillColor('#FCF9F2');c.rect(0,0,595,842,fill=1,stroke=0)
 t(34,799,'Apnaa',23,'Times-Bold',rust);t(355,802,'PRODUCT RESEARCH     /     INDIA     +     GLOBAL',8,'Helvetica-Bold')
 t(34,749,['Why families need a digital home','What makes a memory last?'][page],31,'Times-Bold')
 para(35,723,['A family should be able to hear a story in the original voice, understand it in a preferred language and find it again years later. Five findings shape how that starts.','A recording becomes more useful when relatives can read it, control who sees it and add what they remember. These five findings suggest what to test with families.'][page],524,11.5)
 for k in range(5):
  i=5*page+k;a,b,h,d,r=rows[i].split('|');b=int(b);y=677-k*120
  c.setStrokeColor('#C7D3C9');c.line(35,y,560,y)
  t(35,y-22,'POINT  %02d'%(i+1),9,'Helvetica-Bold',rust);t(35,y-52,a,21,'Times-Bold',rust)
  t(144,y-22,h,14,'Helvetica-Bold')
  z=para(144,y-39,d,416)
  z=para(144,z-3,r,416,10.4,'#16675E')
  assert z>=y-109,(i,z-y)
  t(144,y-111,'Source   /   '+sources[b]+'   >',8.6,'Helvetica',rust)
  c.linkURL(urls[b],(144,y-115,550,y-101))
 c.setFillColor(ink);c.rect(0,0,595,71,fill=1,stroke=0)
 para(35,46,['Reading the evidence   /   Click each source to open it. These figures describe different populations and years. They cannot be combined into an estimate of paying families.','Pilot in India   /   Compare families using prompts with those using a blank archive. After 30 days, count the share in each group where a second generation revisited a saved story.'][page],476,10,'#FFFFFF')
 t(533,33,str(page+1)+' / 2',10,'Helvetica-Bold','#FFFFFF');c.showPage()
c.save()
