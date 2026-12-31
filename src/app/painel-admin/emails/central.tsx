'use client'
import {useEffect,useState} from 'react'
import {models,renderMail,type Setting} from '@/lib/wd-mail'
type Data={settings:(Setting&{kind:string})[],history:{id:string,created:string,kind:string,recipient:string,state:string,issue:string,tries:number,direct:boolean,provider:string}[],shops:{id:string,nome:string,decision:string}[],usage:{day:number,month:number,daily:number,monthly:number}}
const states:Record<string,string>={queued:'Na fila',sending:'Enviando',processing:'Processando',sent:'Aceito pelo provedor',delivered:'Entregue',delayed:'Aguardando confirmação',unknown:'Entrega não confirmada',failed:'Falha',bounced:'Devolvido',suppressed:'Suprimido',complained:'Reclamação',obsolete:'Desatualizado',quota:'Limite atingido',invalid:'Endereço inválido',disabled:'Desativado'}
export default function Central(){
 const [data,set]=useState<Data>(),[kind,choose]=useState('received'),[form,edit]=useState<Setting>(models.received),[msg,show]=useState('Carregando…'),[busy,lock]=useState(false),[offset,page]=useState(0)
 function select(k:string,d=data){choose(k);edit(d?.settings.find(v=>v.kind===k)||models[k])}
 async function refresh(o=0,reset=false){
 const r=await fetch('/api/admin/emails?offset='+o,{cache:'no-store'})
 if(!r.ok)throw Error('Erro ao consultar histórico.')
 const d:Data=await r.json();set(d);page(o);if(reset)select(kind,d)
 }
 useEffect(()=>{refresh(0,true).then(()=>show('')).catch(()=>show('Central indisponível. Atualize a página.'))},[])
 async function post(action:string,extra:Record<string,unknown>={}){
 lock(true);show('Processando…')
 try{const r=await fetch('/api/admin/emails',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...form,kind,action,...extra})})
 const b=await r.json();if(!r.ok)throw Error(b.error)
 await refresh();show(action==='test'?'Teste enviado ao ADM.':action==='retry'||action==='decide'?'Aviso colocado na fila.':'Alterações salvas.')
 }catch(e){show(e instanceof Error?e.message:'Erro de conexão.')}finally{lock(false)}
 }
 const sample=kind==='correct'?'Confira o telefone de contato da loja.':kind==='rejected'?'Exemplo de motivo informado pela administração.':kind==='otp'?'482 716':models[kind].icon==='R$'?'R$ 50,00 • Vencimento em 10/01':models[kind].icon==='?'?'Dúvida sobre o cardápio':kind==='week'||kind==='month'?'42 pedidos • R$ 1.254,00':''
 return <main className="wdcentral"><style>{`
 .wdcentral{max-width:1060px;margin:auto;padding:30px 14px 120px;text-align:center;color:#153f31;font:15px/1.55 system-ui;overflow-wrap:anywhere}
 .wdcentral section{border:1px solid #d9eae0;background:white;border-radius:22px;padding:18px;margin:16px auto}
 .wdcentral h1{font-size:28px;font-weight:800}.wdcentral h2{font-size:19px;font-weight:700;margin:8px}
 .wdcentral :is(input:not([type=checkbox]),textarea,select){display:block;box-sizing:border-box;width:100%;padding:11px;border-radius:11px;border:1px solid #bddaca;background:#f7fcfa;color:#153f31;text-align:center;margin:6px auto 14px;font:inherit}
 .wdcentral button,.wdcentral a{display:inline-block;padding:10px 14px;border-radius:12px;color:white;background:#087a43;margin:5px;cursor:pointer;font-weight:bold}
 .wdcentral button:disabled{opacity:.45}.wdcentral article{border-top:1px solid #d9eae0;padding:14px}
 .wdcentral aside{position:sticky;top:8px;z-index:3;background:#06452e;color:white;border-radius:16px;padding:12px}
 @media(min-width:780px){.wdcentral .duo{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:14px}}
 `}</style>
 <a href="/painel-admin">Voltar ao painel</a><h1>Central de E-mails</h1>
 {msg&&<aside role="status">{msg}</aside>}
 {data&&<>
 <section className="duo"><div><h2>Modelos e automações</h2>
 <select aria-label="Modelo" value={kind} onChange={e=>select(e.target.value)}>{Array.from(new Set(Object.values(models).map(m=>m.group))).map(g=><optgroup key={g} label={g}>{Object.keys(models).filter(k=>models[k].group===g).map(k=><option value={k} key={k}>{models[k].subject}</option>)}</optgroup>)}</select>
 <label><input type="checkbox" checked={form.enabled} onChange={e=>edit({...form,enabled:e.target.checked})}/> Envio ativo</label>
 {kind==='otp'&&<p>Desativar impede a recuperação por código.</p>}
 <label style={{display:'block'}}>Assunto e título<input maxLength={140} value={form.subject} onChange={e=>edit({...form,subject:e.target.value})}/></label>
 <label>Mensagem<textarea rows={5} maxLength={2500} value={form.body} onChange={e=>edit({...form,body:e.target.value})}/></label>
 {!!models[kind].hours&&<label>{kind==='soon'?'Antecedência':'Intervalo'} em horas<input type="number" min={1} max={8760} value={form.hours} onChange={e=>edit({...form,hours:Number(e.target.value)})}/></label>}
 <button disabled={busy} onClick={()=>post('save')}>Salvar modelo</button>
 <button disabled={busy} onClick={()=>post('test')}>Testar versão salva no ADM</button>
 <p>Os dados do evento são inseridos automaticamente.</p></div>
 <iframe sandbox="" title="Prévia do e-mail" style={{width:'100%',height:690,border:0,borderRadius:16}} srcDoc={renderMail(kind,form,'Loja Exemplo',sample,'',models[kind].optional?'#':'').html}/></section>
 {!!data.shops.length&&<section><h2>Cadastros em análise</h2>{data.shops.map(s=><article key={s.id}><strong>{s.nome}</strong><p>{s.decision==='rejected'?'Recusado • acesso não liberado':s.decision==='correct'?'Aguardando correção':'Aguardando análise'}</p>
 {s.decision!=='rejected'&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(confirm('Confirmar a decisão e enviar o motivo ao lojista?'))post('decide',{kind:f.get('decision'),id:s.id,detail:f.get('reason')})}}>
 <select name="decision"><option value="correct">Solicitar correção</option><option value="rejected">Recusar cadastro</option></select><textarea name="reason" maxLength={700} required placeholder="Motivo e instruções para o lojista"/><button disabled={busy}>Registrar e enviar</button></form>}</article>)}</section>}
 <section><h2>Uso estimado da central • UTC</h2><p>Hoje {data.usage.day} / {data.usage.daily} • Mês {data.usage.month} / {data.usage.monthly}</p>
 <details><summary>Limites locais para e-mails opcionais</summary><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);post('quota',{daily:Number(f.get('day')),monthly:Number(f.get('month'))})}}>Por dia<input name="day" type="number" min="1" defaultValue={data.usage.daily}/>Por mês<input name="month" type="number" min="1" defaultValue={data.usage.monthly}/><button>Salvar limites</button></form></details></section>
 <section><h2>Histórico de envios</h2><button onClick={()=>refresh(offset)}>Atualizar</button>
 {!data.history.length&&<p>Nenhum envio registrado nesta página.</p>}
 {data.history.map(h=><article key={h.id}><strong>{models[h.kind]?.subject}</strong><p>{h.recipient} • {new Date(h.created).toLocaleString('pt-BR')}</p><p>{states[h.state]||h.state} • {h.tries} tentativa(s) • {h.id.slice(0,8)}</p>{h.issue&&<small>{h.issue}</small>}
 {!h.direct&&!h.provider&&['failed','quota'].includes(h.state)&&h.recipient&&<button disabled={busy} onClick={()=>post('retry',{id:h.id})}>Tentar novamente</button>}</article>)}
 <button disabled={!offset} onClick={()=>refresh(offset-40)}>Anterior</button><button disabled={data.history.length<40} onClick={()=>refresh(offset+40)}>Próxima</button></section></>}
 </main>
}