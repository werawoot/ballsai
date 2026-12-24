import { smallPhoto, type StockPhoto } from '@/lib/stock-photos'

// The first thing a page shows is a photo named in CSS, which the browser finds late, after the
// styles and behind the scripts. This tells it at once; React moves the links to <head>. The two
// widths are those of app/glass.css, so only the photo that is shown is loaded.
export default function PreloadPhoto({ photo }: { photo: StockPhoto | null }) {
  if (!photo) return null
  return <>
    <link as="image" fetchPriority="high" href={smallPhoto(photo)} media="(max-width: 640px)" rel="preload" />
    <link as="image" fetchPriority="high" href={photo.src} media="(min-width: 640.02px)" rel="preload" />
  </>
}
