import {mkdirSync,copyFileSync,writeFileSync} from 'node:fs';
for(const route of ['search','v1']){mkdirSync('docs/'+route,{recursive:true});copyFileSync('docs/index.html','docs/'+route+'/index.html')}
copyFileSync('docs/index.html','docs/404.html');writeFileSync('docs/.nojekyll','');
