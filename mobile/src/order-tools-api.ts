import { webRequest } from './web-api'
type Member = {user_id:string;nome:string;ativo:boolean;role:string}
export async function couriers(storeId:string, signal:AbortSignal){
  const {equipe}=await webRequest<{equipe:Member[]}>(storeId,'/api/equipe','GET',undefined,signal)
  return equipe.filter(m=>m.role==='motoboy' && m.user_id).map(m=>({id:m.user_id,nome:m.nome,ativo:m.ativo}))
}
export function assignCourier(storeId:string,orderId:string,courierId:string|null){
  return webRequest<{entregador_id:string|null}>(storeId,'/api/pedidos/'+orderId+'/entregador','POST',{entregador_id:courierId})
}
