import './globals.css';
import { Inter } from 'next/font/google';
import CustomToaster from '../components/ui/CustomToaster';
import { LanguageProvider } from '../lib/LanguageContext';

const inter = Inter({ subsets: ['latin'], display: 'swap' });

export const metadata = {
  title: 'HahuBingo – Premier Multiplayer Bingo Platform',
  description: 'Play multiplayer Bingo and win real prizes. Ethiopia\'s premium online Bingo platform.',
  keywords: 'bingo, ethiopia, multiplayer, gaming, prizes',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={inter.className}>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#020818" />
      </head>
      <body>
        <LanguageProvider>
          {children}
          <CustomToaster />
        </LanguageProvider>
      </body>
    </html>
  );
}


