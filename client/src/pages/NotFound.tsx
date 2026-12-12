import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="mx-auto grid max-w-xl gap-4 px-4 py-24 text-center">
      <p className="eyebrow">404</p>
      <h1 className="font-display text-4xl font-bold">Nothing orbits here.</h1>
      <p className="text-sm text-muted">The page you were looking for does not exist or has moved.</p>
      <Button asChild className="justify-self-center">
        <Link to="/">Back to home</Link>
      </Button>
    </div>
  );
}
