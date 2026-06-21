import type { Metadata } from "next";
import { Space_Grotesk } from "next/font/google"; // Swapping to a sleek, modern font
import "./globals.css";

// Configure the font
const spaceGrotesk = Space_Grotesk({ 
  subsets: ["latin"],
  variable: "--font-space-grotesk", // Optional: sets a CSS variable if you need it
});

export const metadata: Metadata = {
  title: "Cubitect | AI Minecraft Builder",
  description: "AI-assisted Minecraft architecture tool with editable structures.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // We add the font's className to the body so it applies everywhere
    <html lang="en" className="dark"> 
      <body className={`${spaceGrotesk.className} antialiased`}>
        {children}
      </body>
    </html>
  );
}