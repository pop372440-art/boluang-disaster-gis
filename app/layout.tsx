import type { Metadata } from "next";
import { Prompt, Sarabun } from "next/font/google";
import "./globals.css";
import "./civic.css";

// 🚨 1. Import ผู้ช่วยบ่อหลวงเข้ามาใช้งาน
import SmartHelper from '@/components/SmartHelper';

// 📈 2. Import Vercel Analytics (เก็บสถิติผู้ใช้งาน)
import { Analytics } from "@vercel/analytics/react";

const bodyFont = Sarabun({subsets:['thai','latin'],weight:['400','500','600','700'],display:'swap',variable:'--bl-body'})
const titleFont = Prompt({subsets:['thai','latin'],weight:['500','600','700'],display:'swap',variable:'--bl-title'})

// 🌟 ตั้งค่า SEO และ Social Sharing (OG Image) + เก็บค่า PWA เดิมไว้
const gisTitle = 'บ่อหลวง GIS | ระบบสารสนเทศเพื่อการบริหารจัดการสาธารณภัย'
const gisDescription = 'เทศบาลตำบลบ่อหลวง อำเภอฮอด จังหวัดเชียงใหม่ · ติดตามไฟป่า หมอกควัน ฝุ่น PM2.5 ฝน และน้ำท่วม พร้อมแจ้งเหตุสาธารณภัย'

export const metadata: Metadata = {
  manifest: '/manifest.webmanifest',
  metadataBase: new URL('https://boluang-disaster-gis.vercel.app'),
  title: gisTitle,
  description: gisDescription,
  keywords: ['บ่อหลวง', 'แจ้งเหตุ', 'ไฟป่า', 'น้ำท่วม', 'PM2.5', 'Smart City', 'เชียงใหม่', 'GIS'],
  appleWebApp: { title: 'บ่อหลวง GIS', statusBarStyle: 'black-translucent' },
  icons: { apple: '/android-chrome-192x192.png' },
  openGraph: {
    title: gisTitle,
    description: gisDescription,
    url: 'https://boluang-disaster-gis.vercel.app',
    siteName: 'บ่อหลวง GIS',
    images: [
      {
        url: '/og-image.jpg', // อย่าลืมเอารูปไปใส่ในโฟลเดอร์ public นะครับ
        width: 1200,
        height: 630,
        alt: 'Bo Luang Disaster GIS Preview',
      },
    ],
    locale: 'th_TH',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: gisTitle,
    description: gisDescription,
    images: ['/og-image.jpg'],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className={`${bodyFont.variable} ${titleFont.variable} civic h-full antialiased`}>
      <head>
        {/* 🚀 เปิดท่อเชื่อมต่อล่วงหน้าสำหรับโหลดแผนที่ OSM และ Esri เพื่อลด LCP ลงให้ผ่านเกณฑ์ */}
        <link rel="preconnect" href="https://tile.openstreetmap.org" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://server.arcgisonline.com" crossOrigin="anonymous" />
      </head>
      <body className="min-h-full flex flex-col">
        
        {/* เนื้อหาหลักของเว็บ */}
        {children}
        
        {/* 🚨 วางแชทบอทไว้ก่อนปิด Body (ตัวบอทจะลอยอยู่มุมขวาล่างเสมอ) */}
        <SmartHelper />
        
        {/* 📈 วาง Component Analytics ไว้ท้ายสุดเพื่อเก็บสถิติ */}
        <Analytics />
        
      </body>
    </html>
  );
}
