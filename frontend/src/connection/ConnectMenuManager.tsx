/** Hides & shows connects menu and makes hands green */

import React, { useState, useEffect, useRef } from 'react'
import styled from 'styled-components'
import { useAppContext, Setter } from '../context'

import ConnectMenu from './ConnectMenu'

import { noSelect } from '../css-snippets.json'
import { useClickAway } from 'ahooks'

import HandsGreen1Svg from 'assets/icons/hands green 1.svg'
import Hand2Svg from 'assets/icons/hand 2.svg'
import XCircleSvg from 'assets/icons/x-circle.svg'

const ConnectButton = styled.button<{ isCallConnected: boolean, small?: boolean }>`
  ${noSelect}
  pointer-events: initial;
  font: inherit;
  cursor: pointer;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 44px;
  min-height: 44px;
  padding: ${p => p.small ? '6px' : '8px 16px 8px 10px'};
  border-radius: ${p => (p.small || p.isCallConnected) ? '0 20px 0 20px' : '999px'};
  border: ${p => (p.small || p.isCallConnected) ? 'none' : '1px solid #e0b45a'};
  background: ${p => (p.small || p.isCallConnected) ? 'none' : '#FFCD70'};
  color: #3d2a12;
  font-weight: 700;
  font-size: 16px;
  font-family: ui-rounded, "Trebuchet MS", "Segoe UI", sans-serif;
  & > img {
    width: ${p => p.small ? '32px' : p.isCallConnected ? '72px' : '28px'};
    height: auto;
    pointer-events: none;
  }
`
const OtherName = styled.div`
  font-size: 18px;
  color: #a0a0a0;
  border-radius: 22px;
  border: 1px solid #666;
  display: inline-block;
  padding: 4px 12px 4px 32px;
  margin-left: -26px;
`
const RemoveButton = styled.img`
  width: 20px;
  pointer-events: initial;
  position: relative;
  top: 3px;
`


export default function ConnectMenuManager(props: { otherName: string, setOtherName: Setter<string>, callerType: string }): JSX.Element {
    const [connectButtonIcon, setConnectButtonIcon] = useState<string>()
    const [isConnectMenuOpen, setIsConnectMenuOpen] = useState<boolean>()

    const {
        isCallConnected, myName
    } = useAppContext()

    const rootRef = useRef(null)
    useClickAway(() => setIsConnectMenuOpen(false), rootRef)

    useEffect(() => {
        setConnectButtonIcon(isCallConnected ? HandsGreen1Svg : Hand2Svg)
        if (isCallConnected) setIsConnectMenuOpen(false)
    }, [isCallConnected])

    useEffect(function openConnectMenuWhenJoiningWithEmptyName() {
        if (myName === '' && props.otherName.length > 1) setIsConnectMenuOpen(true)
    }, [myName, props.otherName])

    useEffect(() => {
        if (isConnectMenuOpen) window.dispatchEvent(new Event('splashcall-dismiss-intro'))
    }, [isConnectMenuOpen])

    useEffect(() => {
        if (props.callerType != null) setIsConnectMenuOpen(false)
    }, [props.callerType])

    return <div ref={rootRef} style={{ width: isConnectMenuOpen ? '100%' : 'auto', marginLeft: 'auto', pointerEvents: 'none' }}>
        {!isConnectMenuOpen ?
            <div style={{ paddingBottom: '12px' }}>
                {props.otherName != '' && !isCallConnected && <div style={{ display: 'inline-block', marginRight: '16px', marginBottom: '4px' }}>
                    <RemoveButton
                        id="RemoveButton"
                        src={XCircleSvg}
                        alt="Clear their name"
                        aria-label="Clear their name"
                        onClick={() => { props.setOtherName('') }} />
                    <OtherName>{props.otherName}</OtherName>
                </div>}
                <ConnectButton
                    id="ConnectOpenButton"
                    type="button"
                    aria-label={isCallConnected ? 'Call options' : 'Start a call'}
                    title={isCallConnected ? 'Call options' : 'Start a call'}
                    onClick={e => {
                        e.stopPropagation()
                        setIsConnectMenuOpen(true)
                    }}
                    {...{ isCallConnected }}
                >
                    <img src={connectButtonIcon} alt="" />
                    {!isCallConnected && <span>Start a call</span>}
                </ConnectButton>
            </div>
            :
            <ConnectMenu otherName={props.otherName} setOtherName={props.setOtherName}>
                <ConnectButton
                    id="ConnectCloseButton"
                    type="button"
                    aria-label="Close"
                    title="Close"
                    {...{ isCallConnected }}
                    small
                    onClick={() => setIsConnectMenuOpen(false)}
                    style={{ float: 'right' }}>
                    <img src={connectButtonIcon} alt="" />
                </ConnectButton>
            </ConnectMenu>
        }
    </div>
}
