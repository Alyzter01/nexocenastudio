import {test,expect} from '@playwright/test';
// Wait for the specific project snapshot, not an earlier "Sincronizado" state.
function waitForProjectSave(page: import('@playwright/test').Page, matches: (data: any) => boolean) {
 return page.waitForResponse(response => {
  const request = response.request();
  if (request.method() !== 'PUT' || !/\/api\/projects\/[^/?]+(?:\?.*)?$/.test(response.url())) return false;
  try { return matches(request.postDataJSON().data); } catch { return false; }
 });
}
test('cadastro, projeto vazio, autosave, restauração e interface mobile',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'Ainda não tenho uma conta'}).click();
 await page.getByLabel('E-mail').fill(`browser-${crypto.randomUUID()}@example.com`);await page.getByLabel('Senha',{exact:true}).fill('strong-browser-password');await page.getByRole('button',{name:'Criar conta',exact:true}).click();
 await page.getByRole('button',{name:'Novo projeto',exact:true}).click();await page.getByLabel('Nome do projeto').fill('História de homologação');await page.getByRole('button',{name:'Criar projeto',exact:true}).click();
 await expect(page.getByLabel('Roteiro',{exact:true})).toHaveValue('');
 const saved=waitForProjectSave(page,data=>data.script==='A primeira luz atravessa a cidade.'&&data.scenes?.some((scene: any)=>scene.title==='Primeira luz'));
 await page.getByLabel('Roteiro',{exact:true}).fill('A primeira luz atravessa a cidade.');await page.getByRole('button',{name:'Adicionar',exact:true}).click();await page.getByLabel('Título',{exact:true}).fill('Primeira luz');
 expect((await saved).ok()).toBeTruthy();await expect(page.locator('.save-state')).toHaveText('Sincronizado');await page.reload();await expect(page.getByLabel('Roteiro',{exact:true})).toHaveValue('A primeira luz atravessa a cidade.');await expect(page.getByLabel('Título',{exact:true})).toHaveValue('Primeira luz');
 await expect(page.getByRole('button',{name:'Estimar custo de vídeo'})).toBeDisabled();await page.setViewportSize({width:390,height:844});await expect(page.getByRole('button',{name:'Aprovar cena',exact:true})).toBeDisabled();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 for(const viewport of [{width:320,height:640},{width:844,height:390},{width:1440,height:900}]){await page.setViewportSize(viewport);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)}
 await page.screenshot({path:'test-results/studio-desktop.png',fullPage:true});
 await page.getByRole('button',{name:'Projetos',exact:true}).click();await expect(page.getByRole('heading',{name:/Boas histórias/})).toBeVisible();await page.reload();await expect(page.getByRole('heading',{name:/Boas histórias/})).toBeVisible();
});
test('site web: custo e confirmação explícita antes de enviar vídeo (API simulada)',async({page})=>{
 let paidRequests=0;let sceneId="";let submitted=false;
 await page.route('**/api/video/provider',route=>route.fulfill({json:{state:'configured_unverified',model:'gen4.5',reason:'Provedor simulado para teste'}}));
 await page.route('**/api/video/jobs',async route=>{if(route.request().method()==='POST'){paidRequests++;submitted=true;await route.fulfill({status:202,json:{id:'mock',status:'PENDING'}})}else await route.fulfill({json:submitted?[{id:'mock-task',sceneId,status:'PENDING',mediaId:null,error:null}]:[]})});
 await page.route('**/api/video/jobs/*',route=>route.fulfill({json:{id:'mock-task',sceneId,status:'RUNNING',mediaId:null,error:null}}));
 await page.route('**/api/video/quotes',route=>{sceneId=route.request().postDataJSON().sceneId;return route.fulfill({json:{id:crypto.randomUUID(),credits:72,model:'gen4.5',input:{prompt:'Cena simulada',duration:6,ratio:'16:9'},notice:'Estimativa fictícia apenas no teste; nenhuma geração paga.'}})});
 await page.goto('/');await page.getByRole('button',{name:'Ainda não tenho uma conta'}).click();await page.getByLabel('E-mail').fill(`confirm-${crypto.randomUUID()}@example.com`);await page.getByLabel('Senha',{exact:true}).fill('strong-browser-password');await page.getByRole('button',{name:'Criar conta',exact:true}).click();
 await page.getByRole('button',{name:'Novo projeto',exact:true}).click();await page.getByLabel('Nome do projeto').fill('Site responsivo');await page.getByRole('button',{name:'Criar projeto',exact:true}).click();const saved=waitForProjectSave(page,data=>data.scenes?.length===1);await page.getByRole('button',{name:'Adicionar',exact:true}).click();expect((await saved).ok()).toBeTruthy();await expect(page.locator('.save-state')).toHaveText('Sincronizado');
 await page.getByRole('button',{name:'Estimar custo de vídeo'}).click();await expect(page.getByRole('dialog')).toBeVisible();expect(paidRequests).toBe(0);await expect(page.getByRole('button',{name:'Cancelar',exact:true})).toBeFocused();await page.keyboard.press('Shift+Tab');await expect(page.getByRole('button',{name:'Autorizar geração paga'})).toBeFocused();await expect(page.getByText('72 créditos estimados da API Runway')).toBeVisible();await page.getByRole('button',{name:'Cancelar',exact:true}).click();expect(paidRequests).toBe(0);
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'Estimar custo de vídeo'}).click();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.getByRole('button',{name:'Autorizar geração paga'}).click();await expect(page.getByRole('dialog')).toHaveCount(0);expect(paidRequests).toBe(1);await expect(page.getByText('Gerando vídeo',{exact:true})).toBeVisible();await page.reload();await expect(page.getByText('Gerando vídeo',{exact:true})).toBeVisible();expect(paidRequests).toBe(1);
 await page.setViewportSize({width:1440,height:900});await page.getByRole('button',{name:'Ajustes',exact:true}).click();await expect(page.getByRole('heading',{name:'Acesso pelo navegador'})).toBeVisible();await expect(page.getByRole('link',{name:/APK|Aplicativo Android/})).toHaveCount(0);
});

test('interface privada esconde criação de conta',async({page})=>{await page.route('**/api/auth/config',r=>r.fulfill({json:{private:true,registrationEnabled:false}}));await page.goto('/');await expect(page.getByRole('button',{name:'Entrar no studio'})).toBeVisible();await expect(page.getByRole('button',{name:'Ainda não tenho uma conta'})).toHaveCount(0);await expect(page.getByText('Acesso privado. Solicite ao proprietário sua conta.')).toBeVisible();});
