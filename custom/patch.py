import json, re, glob
def sub(path, old, new):
    s=open(path,encoding='utf-8').read(); assert old in s, (path, old[:80]); open(path,'w',encoding='utf-8').write(s.replace(old,new,1))
p='src-tauri/tauri.conf.json'
c=json.load(open(p))
c['productName']='Murattilun Quran'; c['identifier']='com.murattilunquran'
c['app']['windows'][0]['title']='مرتلون قرآن'
c['bundle']['createUpdaterArtifacts']=False
c['plugins']['updater']['endpoints']=[]
json.dump(c,open(p,'w'),ensure_ascii=False,indent='\t')
sub('src/lib/services/VersionService.svelte.ts',
 "	async checkForUpdates(): Promise<UpdateInfo> {\n",
 "	async checkForUpdates(): Promise<UpdateInfo> {\n		// Murattilun Quran: never update from the upstream project.\n		if (1 + 1 === 2) return { hasUpdate: false, changelog: '', latestVersion: '0.0.0' };\n\n")
p='src/lib/classes/Settings.svelte.ts'
sub(p,"language: 'en' as 'ar'","language: 'ar' as 'ar'")
sub(p,"settings.persistentUiState.language = 'en';","settings.persistentUiState.language = 'ar';")
for f in glob.glob('src/lib/i18n/*/*.ts')+['src/lib/components/TitleBar.svelte','src/lib/components/home/Header.svelte']:
    s=open(f,encoding='utf-8').read(); n=s.replace('Quran Caption','مرتلون قرآن' if '/ar/' in f or f.endswith('.svelte') else 'Murattilun Quran')
    if n!=s: open(f,'w',encoding='utf-8').write(n)
open('src/lib/components/home/Footer.svelte','w',encoding='utf-8').write('''<script lang="ts">
	import ClickableLink from './ClickableLink.svelte';
</script>

<footer class="w-screen border-t border-color py-8">
	<div class="container mx-auto px-4 text-center text-secondary text-sm space-y-1">
		<p>© 2026 مرتلون قرآن</p>
		<p>Based on QuranCaption by Rayane Staszewski (CC BY-NC 4.0), modified. Independent project, not affiliated with or endorsed by the original project.</p>
		<ClickableLink url="https://github.com/zonetecde/QuranCaption" label="Original project" />
	</div>
</footer>
''')

# ---- second pass: file names and remaining visible branding
import os, shutil
p='src-tauri/tauri.conf.json'
c=json.load(open(p,encoding='utf-8')); c['mainBinaryName']='Murattilun Quran'
json.dump(c,open(p,'w',encoding='utf-8'),ensure_ascii=False,indent='\t')
rules = [
    (r'qurancaption_(?=project_|subtitles_|backup_|batch_|chapters_|requirements_|multi_)', 'murattilun_'),
    (r'qurancaption-(?=export-cache|local-|seg|mfa|hifz|preproc|fast-export|audio-effect)', 'murattilun-'),
    (r'#QuranCaption', '#مرتلون_قرآن'),
    (r'"QuranCaption";', '"MurattilunQuran";'),
    (r'QuranCaption needs', 'Murattilun Quran needs'),
    (r"(large_image_text: |app_name: )'Quran Caption'", r"\1'Murattilun Quran'"),
    (r"'Quran Caption (Review|Bug Report|Feature Request)'", r"'Murattilun Quran \1'"),
    (r'<title>Quran Caption</title>', '<title>Murattilun Quran</title>'),
]
for root in ('src/lib', 'src/routes', 'src-tauri/src'):
    for d,_,fs in os.walk(root):
        for f in fs:
            if not f.endswith(('.ts','.svelte','.rs','.js')): continue
            path=os.path.join(d,f)
            s=open(path,encoding='utf-8',newline='').read(); n=s
            for a,b in rules: n=re.sub(a,b,n)
            if n!=s: open(path,'w',encoding='utf-8',newline='').write(n)
sub('src/lib/i18n/ar/settings.ts', 'استخدام شرح القرآن', 'استخدام مرتلون قرآن')
sub('src/lib/i18n/ar/home.ts', 'نظرة عامة على شرح القرآن', 'نظرة عامة على مرتلون قرآن')
sub('src/lib/i18n/ar/export.ts', 'تعزيز التسمية التوضيحية للقرآن', 'الترويج لمرتلون قرآن')
sub('src/lib/i18n/ar/export.ts', 'إضافة بطاقة ترويج للتعليق على القرآن الكريم', 'إضافة بطاقة مرتلون قرآن')
here=os.path.dirname(os.path.abspath(__file__))
for n in ('quran_caption_intro.png','quran_caption_intro_phone.png'):
    shutil.copy(os.path.join(here,n), os.path.join('src-tauri/resources',n))

# ---- third pass: English translations need no manual review.
# A partial-ayah subtitle shows the full, unmodified ayah translation and is complete.
p='src/lib/classes/ProjectTranslation.svelte.ts'
sub(p, "subtitle.isFullVerse ? 'completed by default' : 'to review'",
       "subtitle.isFullVerse || edition.language === 'English' ? 'completed by default' : 'to review'")
sub(p, "isFullVerse ? 'completed by default' : 'to review'\n				);",
       "isFullVerse || translationEdition.language === 'English'\n						? 'completed by default'\n						: 'to review'\n				);")
p='src/lib/classes/tracks/subtitles/SubtitleSplitService.ts'
sub(p, "				inherited.status = 'to review';",
"""				// An untouched full-ayah English translation stays complete after a split.
				inherited.status =
					edition.startsWith('eng') && translation.status === 'completed by default'
						? 'completed by default'
						: 'to review';""")
p='src/lib/services/autoSegmentation/apply-segmentation.ts'
sub(p, """			translation.updateStatus('to review', edition);""",
"""			if (edition.language === 'English') {
				const full = project.content.projectTranslation.getVerseTranslation(
					edition,
					clip.getVerseKey()
				);
				if (full && translation.text === full) {
					translation.updateStatus('completed by default', edition);
					continue;
				}
			}
			translation.updateStatus('to review', edition);""")
