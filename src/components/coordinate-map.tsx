'use client'
import { useEffect,useRef,useState } from 'react'
import type { Map as GLMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

type Coords={latitude:number;longitude:number}
export function CoordinateMap({value,onChange,origin,onMove}:{value?:any;origin?:any;onChange:(p:Coords)=>void;onMove?:()=>void}){
  const host=useRef<HTMLDivElement>(null),map=useRef<GLMap|null>(null)
  const cb=useRef({onChange,onMove})
  cb.current={onChange,onMove}
  const [msg,setMsg]=useState('')
  const [ready,setReady]=useState(false)
  const [start]=useState(()=>value?.latitude!=null?value:origin)
  useEffect(()=>{
    let closed=false
    import('maplibre-gl').then(gl=>{
      if(closed||!host.current)return
      const near=start?.latitude!=null&&start?.longitude!=null
      const m=new gl.Map({container:host.current,center:near?[Number(start.longitude),Number(start.latitude)]:[-51,-15],
        zoom:near?16:3,maxZoom:19,dragRotate:false,pitchWithRotate:false,
        style:{version:8,sources:{osm:{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,maxzoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>'}},layers:[{id:'osm',type:'raster',source:'osm'}]}})
      map.current=m
      m.addControl(new gl.NavigationControl({showCompass:false}),'top-right')
      m.on('load',()=>{setReady(true);m.resize()})
      m.on('click',e=>m.easeTo({center:e.lngLat,zoom:Math.min(17,Math.max(m.getZoom()+2,15))}))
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
      m.jumpTo({center:[+value.longitude,+value.latitude],zoom:17})
  },[ready,value?.longitude,value?.latitude])
  function gps(){
    if(!navigator.geolocation)return setMsg('Arraste o mapa para marcar o local.')
    setMsg('Localizando…')
    navigator.geolocation.getCurrentPosition(({coords})=>{
      map.current?.jumpTo({center:[coords.longitude,coords.latitude],zoom:18})
      setMsg('')
    },()=>setMsg('GPS indisponível. Toque no mapa ou arraste para ajustar.'),{enableHighAccuracy:true,timeout:10000})
  }
  return <div className="space-y-2">
    <button type="button" className="w-full rounded-xl border py-3 text-sm font-semibold" onClick={gps} disabled={!ready}>◎ Usar minha localização</button>
    <div className="relative isolate overflow-hidden rounded-xl border">
      <div ref={host} style={{height:270,width:'100%'}}/>
      <svg aria-hidden="true" viewBox="0 0 32 42" width="32" height="42" style={{position:'absolute',left:'50%',top:'50%',transform:'translate(-50%,-100%)',pointerEvents:'none',filter:'drop-shadow(0 2px 3px #0005)'}}><path d="M16 41C11 34 1 23 1 16a15 15 0 1 1 30 0c0 7-10 18-15 25Z" fill="#087944" stroke="white" strokeWidth="2"/><circle cx="16" cy="16" r="6" fill="white"/></svg>
    </div>
    <p className="text-xs" role="status">{msg||'Arraste o mapa até o pino ficar sobre a entrada ou toque na rua para ajustar.'}</p>
  </div>
}