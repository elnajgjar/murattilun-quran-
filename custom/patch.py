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
