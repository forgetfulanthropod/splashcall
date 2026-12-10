import React from 'react'
import ReactDOM from 'react-dom'
import App from './App'
// import reportWebVitals from './reportWebVitals'

// The connector replaces the address bar on startup. Remember a test clock
// request before that happens, so a later card can still see it.
if (typeof window !== 'undefined' && /(?:\?|&)owtest=1(?:&|$)/.test(window.location.search)) {
    (window as Window & { __owtest?: boolean }).__owtest = true
}

ReactDOM.render(
    <React.StrictMode>
        <App />
    </React.StrictMode>,
    document.getElementById('root')
)

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
// reportWebVitals(undefined)
