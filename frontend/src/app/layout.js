import './globals.css';
import CustomToaster from '../components/ui/CustomToaster';
import { LanguageProvider } from '../lib/LanguageContext';

export const metadata = {
  title: 'HahuBingo – Premier Multiplayer Bingo Platform',
  description: 'Play multiplayer Bingo and win real prizes. Ethiopia\'s premium online Bingo platform.',
  keywords: 'bingo, ethiopia, multiplayer, gaming, prizes',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap&font-display=swap"
          rel="stylesheet"
          media="print"
          onLoad="this.media='all'"
        />
        <noscript>
          <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet" />
        </noscript>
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


