import { describe, it, expect } from 'vitest'
import os from 'node:os'
import path from 'node:path'
import { hlsDir, buildHlsOutputArgs } from './output.js'
import { setMaxrate } from '../config.js'

describe('hls output', () => {
  it('hlsDir aponta para tmpdir/streambar-hls', () => {
    expect(hlsDir()).toBe(path.join(os.tmpdir(), 'streambar-hls'))
  })

  it('modo copy usa -c:v copy e flags HLS obrigatórias', () => {
    const args = buildHlsOutputArgs('copy')
    expect(args).toContain('copy')
    const i = args.indexOf('-c:v')
    expect(args[i + 1]).toBe('copy')
    expect(args).toContain('-hls_time')
    expect(args[args.indexOf('-hls_time') + 1]).toBe('2')
    expect(args[args.indexOf('-hls_list_size') + 1]).toBe('6')
    expect(args[args.indexOf('-hls_flags') + 1]).toBe('delete_segments+independent_segments')
    expect(args[args.length - 1]).toBe(path.join(hlsDir(), 'live.m3u8'))
  })

  it('modo transcode usa libx264 high 4.2 com maxrate configurável', () => {
    setMaxrate('5M')
    const args = buildHlsOutputArgs('transcode')
    expect(args[args.indexOf('-c:v') + 1]).toBe('libx264')
    expect(args[args.indexOf('-profile:v') + 1]).toBe('high')
    expect(args[args.indexOf('-maxrate') + 1]).toBe('5M')
    expect(args[args.indexOf('-bufsize') + 1]).toBe('10M')
    setMaxrate('8M')
  })

  it('modo transcode força yuv420p e keyframe a cada 2s (achado em teste real com ffmpeg)', () => {
    // Sem -pix_fmt yuv420p, fontes 4:2:2/4:4:4 falham no profile high.
    // Sem -force_key_frames, os segmentos saem do tamanho do GOP (~8s), não de 2s.
    const args = buildHlsOutputArgs('transcode')
    expect(args[args.indexOf('-pix_fmt') + 1]).toBe('yuv420p')
    expect(args[args.indexOf('-force_key_frames') + 1]).toBe('expr:gte(t,n_forced*2)')
    expect(args[args.indexOf('-sc_threshold') + 1]).toBe('0')
  })

  it('modo transcode usa -level 4.2 por padrão (IPTV/arquivo, achado real: nível maior aceita mas alguns decoders de hardware exigem o nível certo)', () => {
    const args = buildHlsOutputArgs('transcode')
    expect(args[args.indexOf('-level') + 1]).toBe('4.2')
  })

  it('aceita um nível customizado (achado real: captura de tela multi-monitor excede o limite de macroblocos do nível 4.2)', () => {
    // ffmpeg real, captura de tela 3286x1080 (2 monitores): "frame MB size (206x68) >
    // level limit (8704)" com -level 4.2. Screen capture (sources.ts) passa '5.1'.
    const args = buildHlsOutputArgs('transcode', '5.1')
    expect(args[args.indexOf('-level') + 1]).toBe('5.1')
  })
})
