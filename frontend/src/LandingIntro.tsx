import React, { useEffect, useRef, useState } from 'react'
import styled from 'styled-components'
import { useAppContext } from './context'
import SplashcallNameSvg from 'assets/icons/splashcall-name.svg'

const Card = styled.div<{ $shown: boolean }>`
  position: absolute;
  z-index: 40;
  left: 14px;
  right: 14px;
  top: 76px;
  max-width: 420px;
  box-sizing: border-box;
  padding: 12px 14px 14px;
  border-radius: 18px;
  background: rgba(255, 205, 112, 0.94);
  color: #3a2712;
  box-shadow: 0 8px 22px rgba(70, 40, 0, 0.16);
  pointer-events: none;
  font-family: ui-rounded, "Trebuchet MS", "Segoe UI", sans-serif;
  opacity: ${p => p.$shown ? 1 : 0};
  transform: translateY(${p => p.$shown ? '0' : '10px'});
  transition: opacity .35s ease, transform .35s ease;

  @media (min-width: 720px) {
    top: 58px;
    left: 18px;
    right: auto;
  }
`

const Wordmark = styled.img`
  display: block;
  width: min(210px, 72%);
  height: auto;
`

const Subhead = styled.p`
  margin: 8px 0 0;
  font-size: 14px;
  line-height: 1.35;
  font-weight: 600;
`

const Shared = styled.p`
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.35;
`

export default function LandingIntro(): JSX.Element {
  const { settings } = useAppContext()
  const initialCard = useRef(settings.id)
  const [shown, setShown] = useState(true)
  const [mounted, setMounted] = useState(true)

  useEffect(() => {
    const dismiss = () => setShown(false)
    window.addEventListener('pointerdown', dismiss)
    window.addEventListener('splashcall-dismiss-intro', dismiss)
    return () => {
      window.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('splashcall-dismiss-intro', dismiss)
    }
  }, [])

  useEffect(() => {
    if (settings.id !== initialCard.current) setShown(false)
  }, [settings.id])

  useEffect(() => {
    if (shown) return undefined
    const timeout = window.setTimeout(() => setMounted(false), 380)
    return () => window.clearTimeout(timeout)
  }, [shown])

  if (!mounted) return <></>

  return <Card $shown={shown}>
    <Wordmark src={SplashcallNameSvg} alt="Splashcall" />
    <Subhead>Play games together while you talk. Free voice calls with drawing, chess, mazes and more, right in your browser.</Subhead>
    <Shared>Everything here is shared live with the person you&apos;re calling.</Shared>
  </Card>
}
