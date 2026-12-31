type Faixa={abre:string,fecha:string,ativo?:boolean}
type Config={horarios_dias:Record<string,Faixa>,horarios_especiais?:Record<string,Faixa>}
export function turno(cfg:Config,now=new Date()){
 const local=new Date(now.getTime()-10800000)
 const dias=['dom','seg','ter','qua','qui','sex','sab']
 const get=(d:Date)=>cfg.horarios_especiais?.[d.toISOString().slice(0,10)]??cfg.horarios_dias?.[dias[d.getUTCDay()]]
 const hoje=get(local),ontem=get(new Date(local.getTime()-86400000))
 const min=(s:string)=>Number(s?.slice(0,2))*60+Number(s?.slice(3,5))
 const t=local.getUTCHours()*60+local.getUTCMinutes()
 const anterior=ontem&&ontem.ativo!==false&&min(ontem.fecha)<min(ontem.abre)&&t<min(ontem.fecha)
 const atual=hoje&&hoje.ativo!==false&&t>=min(hoje.abre)&&(min(hoje.fecha)<min(hoje.abre)||t<min(hoje.fecha))
 return {aberto:Boolean(anterior||atual),faixa:anterior?ontem:hoje,motivo:'fora do horário de atendimento'}
}
