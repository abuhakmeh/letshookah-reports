// Inlines src/* into a single publishable page: dist/fh-pl-hub.html
const fs=require('fs'),path=require('path');const r=p=>fs.readFileSync(path.join(__dirname,'..','src',p),'utf8');
const js=s=>s.replace(/<\/script/gi,'<\\/script');
const html=`<title>Food Holding P&amp;L Hub</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600;700&family=Manrope:wght@600;700;800&display=swap">
<style>
${r('styles.css')}
</style>
${r('shell.html')}
<script>
${js(r('engine.js'))}
</script>
<script>
${js(r('app.js'))}
</script>
`;
fs.mkdirSync(path.join(__dirname,'..','dist'),{recursive:true});fs.writeFileSync(path.join(__dirname,'..','dist','fh-pl-hub.html'),html);console.log('built',html.length);
