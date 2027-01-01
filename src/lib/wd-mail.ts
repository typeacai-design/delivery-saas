export type Setting={enabled:boolean,subject:string,body:string,hours:number}
export type Model=Setting & {group:string,icon:string,path:string,cta:string,optional:boolean}
export const models:Record<string,Model>={}
function section(group:string,icon:string,path:string,cta:string,optional=false){
 return (key:string,subject:string,body:string,hours=0,url=path,button=cta)=>{
 models[key]={group,icon,path:url,cta:button,subject,body,hours,optional,enabled:true}
 }}
const start=section('Sua loja','✦','/login','Acessar minha conta')
start('received','Recebemos seu cadastro!','Obrigado por escolher o WeDelivery. Nossa equipe vai analisar os dados da sua loja. Assim que houver uma decisão, vamos avisar por aqui.')
start('approved','Seu cadastro foi aprovado!','Já pode entrar no painel. Comece pelos horários de atendimento, cadastre seus produtos e confira as opções de entrega.',0,'/login','Entrar no painel')
start('correct','Precisamos de um ajuste no cadastro','Confira a orientação abaixo e fale com a equipe pelo canal de atendimento do site para concluir a análise.',0,'/','Abrir WeDelivery')
start('rejected','Atualização sobre seu cadastro','Seu cadastro não foi aprovado. Confira o motivo abaixo. Se precisar de ajuda, procure nossa equipe pelo site.',0,'/','Abrir WeDelivery')
start('setup','Vamos terminar de configurar sua loja?','Confira os dados da loja e conclua as etapas iniciais para começar a receber pedidos.',24,'/dashboard','Continuar configuração')
start('ready','Configuração concluída!','Confira seu cardápio, os preços e os horários antes de compartilhar o link com seus clientes.',0,'/cardapio','Revisar cardápio')
start('first','Chegou o primeiro pedido!','Parabéns por essa conquista! Confira os detalhes e acompanhe cada etapa no painel.',0,'/pedidos','Ver pedidos')
start('ordersYesterday','Revise os pedidos de ontem','Estes pedidos continuam em aberto. Confira cada um e atualize a etapa no painel. Se a entrega ou a retirada já aconteceu, finalize o pedido para manter seus relatórios em dia.',0,'/pedidos','Acessar meus pedidos')
export const reminderSample='31/12/2026 • 2 pedidos pendentes\n#1045 • 18:32 • Preparando\n#1058 • 21:15 • Pronto'
const sec=section('Acesso e segurança','◆','/recuperar-senha','Proteger minha conta')
sec('otp','Seu código de recuperação','Digite o código na tela de recuperação. Nunca compartilhe este código. Se não fez esse pedido, ignore a mensagem.',0,'','')
sec('password','Sua senha foi alterada','Se você fez essa alteração, está tudo certo. Se não reconhece a mudança, redefina sua senha agora.')
sec('reset','Sua senha foi redefinida pela administração','Use a recuperação de senha para definir uma senha pessoal. Se não solicitou ajuda, entre em contato com o suporte.')
sec('old','O e-mail de acesso mudou','Este endereço deixou de ser usado para entrar na conta. Se você não fez a mudança, fale com o suporte imediatamente.',0,'/','Abrir WeDelivery')
sec('new','Seu novo e-mail de acesso','Este endereço já pode ser usado para entrar no WeDelivery. Se não reconhece a alteração, redefina a senha.')
sec('device','Acesso em um novo navegador','Registramos um acesso em um navegador que ainda não reconhecemos. Se foi você, não precisa fazer nada. Caso contrário, altere a senha.')
sec('invite','Convite para a equipe','Você recebeu um convite para trabalhar em uma loja no WeDelivery. Use este mesmo e-mail para entrar. Se não conhece a loja, ignore o convite.',0,'/login','Aceitar convite')
sec('removed','Acesso à equipe encerrado','Seu vínculo de acesso com esta loja foi encerrado. Em caso de dúvida, procure o responsável pela loja.',0,'','')
const fin=section('Financeiro','R$','/financeiro?aba=contas','Ver financeiro')
fin('near','Você atingiu 80% da faixa gratuita','Acompanhe o faturamento deste mês e planeje os próximos passos da loja.')
fin('limit','Sua loja alcançou o limite gratuito','A mensalidade depende do faturamento apurado no fechamento do mês. Confira os valores no painel.')
fin('invoice','Sua fatura está disponível','Confira o valor e o vencimento. Use o painel para acessar as formas de pagamento.')
fin('soon','Sua fatura vence em breve','Antecipe o pagamento para continuar recebendo pedidos sem interrupções.',72)
fin('today','Sua fatura vence hoje','Após o vencimento, uma fatura em aberto impede novos pedidos. Pague pelo painel para manter a loja recebendo pedidos.')
fin('late','Fatura vencida • pedidos bloqueados','O prazo terminou e ainda há uma fatura em aberto. Regularize as pendências para liberar novos pedidos.')
fin('blocked','Sua loja foi bloqueada','Confira o motivo abaixo e fale com a administração para regularizar o acesso.',0,'/','Abrir WeDelivery')
fin('back','Sua loja foi liberada','O bloqueio foi removido. Confira os horários de atendimento e o funcionamento da loja.',0,'/dashboard','Conferir loja')
fin('paid','Pagamento confirmado!','Registramos o pagamento da sua fatura. O histórico atualizado está no painel.')
fin('failed','Pagamento recusado','A tentativa de pagamento não foi aprovada. Confira a fatura antes de tentar novamente ou escolher outro meio de pagamento.')
const help=section('Atendimento','?','/suporte','Acompanhar chamado')
help('ticket','Recebemos seu chamado','Nossa equipe recebeu sua solicitação. Você pode acompanhar o atendimento pelo painel.')
help('answer','O suporte respondeu','Há uma nova mensagem da equipe. Abra o chamado para ler a resposta e continuar a conversa.')
help('waiting','Precisamos da sua resposta','Nossa equipe precisa de mais informações para continuar o atendimento. Confira a última mensagem no chamado.')
help('resolved','Chamado resolvido','A equipe marcou sua solicitação como resolvida. Confira a solução no histórico do chamado.')
help('closed','Atendimento encerrado','O atendimento foi encerrado. O histórico continua disponível para consulta.')
const extra=section('Novidades e resultados','↗','/dashboard','Abrir painel',true)
extra('day3','Seus primeiros passos no WeDelivery','Cadastre um produto com foto, confira o preço e teste seu link antes de divulgá-lo.',72)
extra('day7','Vamos colocar sua loja no ar?','Sua configuração ainda está incompleta. Retome de onde parou e confira os dados de entrega.',168)
extra('idle','Como vai sua loja?','Faz um tempo que você não entra no painel. Confira os horários e atualize seu cardápio para receber novos pedidos.',336)
extra('week','Sua semana em números','Confira os pedidos contabilizados e o faturamento da última semana completa.',0,'/relatorios','Ver resultados')
extra('month','Seu fechamento mensal','Veja os resultados do mês anterior e use o relatório para planejar o próximo mês.',0,'/relatorios','Ver resultados')
extra('news','Novidades do WeDelivery','Confira o que mudou no seu painel.')
const adm=section('Administração','W','/painel-admin/lojistas','Consultar lojistas')
adm('pending','Novo cadastro para análise','Uma loja aguarda sua aprovação. Confira os dados antes de liberar o acesso.')
adm('pending24','Cadastro ainda pendente','Esta solicitação continua aguardando sua análise.',24)
adm('lead','Nova solicitação de teste grátis','Confira os dados enviados pelo formulário de contato.')
adm('support','Novo chamado de suporte','Uma loja precisa de ajuda. Abra o chamado para iniciar o atendimento.',0,'/painel-admin/chamados','Abrir chamados')
adm('reply','O lojista respondeu','Há uma nova mensagem no chamado.',0,'/painel-admin/chamados','Abrir chamados')
adm('subscriber','Primeira mensalidade paga','A loja confirmou o primeiro pagamento de assinatura.')
adm('income','Mensalidade recebida','Um pagamento foi confirmado. Confira os dados da fatura.')
adm('overdue','Mensalidade em atraso','A fatura venceu sem confirmação de pagamento e há restrição para novos pedidos.')
adm('block','Loja bloqueada','Confira o motivo e acompanhe a regularização da loja.')
adm('error','Falha na entrega de e-mail','Confira a ocorrência na Central de E-mails antes de tentar novamente.',0,'/painel-admin/emails','Ver histórico')
adm('overview','Balanço mensal do WeDelivery','Confira o desempenho das lojas e os recebimentos do mês anterior.',0,'/painel-admin/faturamento','Ver faturamento')
export const site='https://wedelivery.site'
const escape=(s:string)=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll('\n','<br>')
export function renderMail(key:string,config:Partial<Setting>={},name='',detail='',target='',manage=''){
 const m=models[key], subject=(config.subject||m.subject).replace(/[\r\n]/g,' '),body=config.body||m.body
 const url=target||(m.path?site+m.path:'')
 const card=detail?'<div style="margin:24px auto;background:#edfcf3;border:1px solid #baebce;border-radius:16px;padding:18px;color:#075c37;font-weight:700;font-size:'+(key==='otp'?'30px;letter-spacing:5px':'17px')+';line-height:1.6">'+escape(detail)+'</div>':''
 const html=`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
 <body style="margin:0;background:#eff6f2;font-family:Arial,sans-serif;text-align:center"><div style="display:none;max-height:0;overflow:hidden">${escape(body)}</div>
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:28px 12px;text-align:center">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:white;border-radius:24px;overflow:hidden;border:1px solid #dbebe1">
 <tr><td align="center" bgcolor="#063f2b" style="padding:24px 22px 30px;background:linear-gradient(135deg,#063929,#087446);color:white;text-align:center">
 <img src="${site}/marca-email.png" width="42" height="42" alt="" style="vertical-align:middle"> <b style="vertical-align:middle;font-size:22px;letter-spacing:-1px">WeDelivery</b>
 <div style="margin:24px auto 12px;width:54px;line-height:54px;border-radius:18px;background:#ccffcd;color:#075c37;font-size:24px;font-weight:bold">${m.icon}</div>
 <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#c0ffcf">${m.group}</div>
 <h1 style="font-size:26px;line-height:1.22;margin:12px 0 0;color:white">${escape(subject)}</h1></td></tr>
 <tr><td align="center" style="text-align:center;padding:28px 24px 34px;color:#385549;line-height:1.6;font-size:16px;overflow-wrap:anywhere">
 ${name?'<strong style="color:#063929">'+escape(name)+'</strong>':''}
 <p style="margin:10px auto 18px">${escape(body)}</p>${card}
 ${url?'<a href="'+escape(url)+'" style="display:inline-block;background:#087843;color:white;padding:14px 26px;text-decoration:none;border-radius:12px;font-weight:bold">'+m.cta+' &nbsp;→</a>':''}
 </td></tr></table><div style="padding:20px;font-size:12px;color:#526c5e;line-height:1.8">WeDelivery &nbsp; • &nbsp; wedelivery.site<br>${manage?'<a style="color:#07643d" href="'+escape(manage)+'">Preferências e cancelamento de e-mails</a>':'Mensagem automática do WeDelivery'}</div></td></tr></table></body></html>`
 return {subject,html,text:[subject,name,body,detail,url,manage].filter(Boolean).join('\n\n')}
}
