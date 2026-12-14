'use client'
import { useEffect, useRef, useState } from 'react'

export function useOrderAlarm(ringing: boolean) {
  const [ready, setReady] = useState(false)
  const once = useRef(() => {})
  const activate = useRef(() => {})
  const reconcile = useRef(() => {})
  const wanted = useRef(false)
  useEffect(() => {
    let audio: AudioContext | undefined, buffer: AudioBuffer | undefined
    let source: AudioBufferSourceNode | undefined, disposed = false
    const abort = new AbortController()
    const stop = () => { source?.stop(); source?.disconnect(); source = undefined }
    // A media element can keep playing when a browser suspends Web Audio.
    // Keep the current source until actual playback starts, including on rejected play().
    const media = typeof window.Audio === 'function' ? new window.Audio() : null
    let starting = false, playing = false, failed = false
    const pauseMedia = () => {
      if (!media) return
      playing = false
      media.pause()
      if (media.currentTime) media.currentTime = 0
    }
    const sync = () => {
      if (disposed) return
      setReady(playing || (audio?.state === 'running' && !!buffer))
      if (!wanted.current) { stop(); pauseMedia(); failed = false; return }
      if (playing) return
      if (media && document.hidden && !starting && !failed) {
        starting = true
        if (!media.src) media.src = '/sounds/pedido-novo.mp3'
        void media.play().catch(() => {
          if (!disposed && wanted.current && !playing) failed = true
        }).finally(() => { starting = false })
      }
      if (audio?.state !== 'running' || !buffer || source) return
      source = audio.createBufferSource()
      source.buffer = buffer
      source.loop = true
      const gain = audio.createGain()
      gain.gain.value = 3
      source.connect(gain)
      gain.connect(audio.destination)
      source.onended = () => gain.disconnect()
      source.start()
    }
    if (media) {
      media.loop = true
      media.onplaying = () => {
        if (disposed || !wanted.current) { pauseMedia(); return }
        playing = true
        stop()
        setReady(true)
      }
      media.onpause = media.onerror = () => {
        if (!playing || !wanted.current || disposed) return
        playing = false
        failed = true
        sync()
      }
    }
    const unlock = () => {
      if (disposed) return
      try {
        if (!audio || audio.state === 'closed') {
          const Audio = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext
          const ctx = audio = new Audio()
          ctx.onstatechange = sync
          // Keep a short double chime available even if the MP3 fails to load or decode.
          const fallback = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
          const samples = fallback.getChannelData(0)
          for (let i=0; i<ctx.sampleRate*0.8; i++) {
            const t = (i/ctx.sampleRate)%0.4
            samples[i] = 0.12*Math.sin(2*Math.PI*880*t)*Math.exp(-12*t)
          }
          buffer = fallback
          void fetch('/sounds/pedido-novo.mp3',{signal:abort.signal})
            .then(r => { if (!r.ok) throw Error(); return r.arrayBuffer() })
            .then(data => ctx.decodeAudioData(data))
            .then(decoded => { if (!disposed && ctx===audio) { buffer=decoded; stop(); sync() } })
            .catch(() => { /* retain the local chime */ })
        }
        if (audio.state !== 'running') void audio.resume().then(sync).catch(sync)
        sync()
      } catch { if (!disposed) setReady(false) }
    }
    once.current = () => {
      if (disposed || wanted.current || !audio || audio.state !== 'running' || !buffer) return
      const ping = audio.createBufferSource()
      ping.buffer = buffer
      ping.connect(audio.destination)
      ping.onended = () => ping.disconnect()
      ping.start()
    }
    activate.current = unlock
    reconcile.current = sync
    const events = ['pointerdown','touchend','click','keydown']
    events.forEach(e => document.addEventListener(e, unlock, true))
    const visible = () => {
      failed = false
      if (!document.hidden && audio) unlock()
      else sync()
    }
    document.addEventListener('visibilitychange', visible)
    return () => {
      disposed=true; abort.abort(); stop()
      if (media) {
        media.onplaying = media.onpause = media.onerror = null
        pauseMedia()
        media.removeAttribute('src')
        media.load()
      }
      events.forEach(e => document.removeEventListener(e, unlock, true))
      document.removeEventListener('visibilitychange',visible)
      if (audio) { audio.onstatechange=null; void audio.close().catch(()=>{}) }
    }
  }, [])
  useEffect(() => { wanted.current = ringing; reconcile.current() },[ringing])
  return {ready, activate, once}
}
