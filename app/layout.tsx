import type { Metadata,Viewport } from "next"
import "@fontsource-variable/inter/index.css"
import "./motion.css"
import "./echo.css"
export const metadata:Metadata={title:"ECHO — Personal Memory OS",description:"Connect your notes, bookmarks, screenshots and PDFs in a private, searchable knowledge graph.",icons:{icon:"/echo.svg"}}
export const viewport:Viewport={themeColor:"#101110",width:"device-width",initialScale:1,viewportFit:"cover",interactiveWidget:"resizes-content"}
export default function RootLayout({children}:{children: React.ReactNode}){
  return <html lang="en"><head><link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials"/><link rel="apple-touch-icon" href="/touch.png"/><meta name="apple-mobile-web-app-capable" content="yes"/></head><body>{children}</body></html>
}
