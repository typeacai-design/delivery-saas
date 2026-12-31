'use client'
import { useEffect,useRef,useState } from 'react'
import 'leaflet/dist/leaflet.css'

type Coords={latitude:number;longitude:number}
export function CoordinateMap({value,onChange,origin,onMove}:{value?:any;origin?:any;onChange:(p:Coords)=>void;onMove?:()=>void}){
  const host=useRef<HTMLDivElement>(null),map=useRef<any>(null)
  const cb=useRef({onChange,onMove})
  cb.current={onChange,onMove}
  const [msg,setMsg]=useState('')
  const [ready,setReady]=useState(false)
  const [start]=useState(()=>value?.latitude!=null?value:origin)
  useEffect(()=>{
    let closed=false
    // @ts-ignore Leaflet não inclui declaração de tipos nesta versão
    import('leaflet').then(mod=>{
      const L=mod.default||mod
      if(closed||!host.current)return
      const near=start?.latitude!=null&&start?.longitude!=null
      const m=L.map(host.current,{zoomControl:false,scrollWheelZoom:false,maxZoom:19,minZoom:3})
      map.current=m
      m.setView(near?[Number(start.latitude),Number(start.longitude)]:[-15,-51],near?16:4)
      L.control.zoom({position:'topright',zoomInTitle:'Aproximar',zoomOutTitle:'Afastar'}).addTo(m)
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
        maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>'
      }).addTo(m)
      setReady(true)
      m.on('click',(e:any)=>m.setView(e.latlng,Math.min(18,Math.max(m.getZoom()+2,15)),{animate:false}))
      m.on('movestart',()=>cb.current.onMove?.())
      m.on('moveend',()=>{
        if(m.getZoom()<15){setMsg('Aproxime o mapa até ver a rua.');return}
        setMsg('')
        const p=m.getCenter().wrap()
        cb.current.onChange({latitude:+p.lat.toFixed(6),longitude:+p.lng.toFixed(6)})
      })
    }).catch(()=>setMsg('Não foi possível abrir o mapa. Tente outro navegador.'))
    return()=>{closed=true;map.current?.remove();map.current=null}
  },[start])
  useEffect(()=>{
    const m=map.current
    if(!ready||!m||value?.longitude==null||value?.latitude==null)return
    const p=m.getCenter()
    if(Math.abs(p.lng-value.longitude)+Math.abs(p.lat-value.latitude)>0.000003)
      m.setView([+value.latitude,+value.longitude],17,{animate:false})
  },[ready,value?.longitude,value?.latitude])
  function gps(){
    if(!navigator.geolocation)return setMsg('Arraste o mapa para marcar o local.')
    setMsg('Localizando…')
    navigator.geolocation.getCurrentPosition(({coords})=>{
      map.current?.setView([coords.latitude,coords.longitude],18,{animate:false})
      setMsg('')
    },()=>setMsg('GPS indisponível. Toque no mapa ou arraste para ajustar.'),{enableHighAccuracy:true,timeout:10000})
  }
  return <div className="space-y-2">
    <button type="button" className="w-full rounded-xl border py-3 text-sm font-semibold" onClick={gps} disabled={!ready}>◎ Usar minha localização</button>
    <div className="relative isolate overflow-hidden rounded-xl border">
      <div ref={host} style={{position:'relative',zIndex:0,height:270,width:'100%'}}/>
      <svg aria-hidden="true" viewBox="0 0 32 42" width="32" height="42" style={{position:'absolute',zIndex:650,left:'50%',top:'50%',transform:'translate(-50%,-100%)',pointerEvents:'none',filter:'drop-shadow(0 2px 3px #0005)'}}><path d="M16 41C11 34 1 23 1 16a15 15 0 1 1 30 0c0 7-10 18-15 25Z" fill="#087944" stroke="white" strokeWidth="2"/><circle cx="16" cy="16" r="6" fill="white"/></svg>
    </div>
    <p className="text-xs" role="status">{msg||'Arraste o mapa até o pino ficar sobre a entrada ou toque na rua para ajustar.'}</p>
  </div>
}