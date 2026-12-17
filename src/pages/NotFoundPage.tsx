import { Link } from 'react-router';
import { Compass } from 'lucide-react';
import { Card } from '@/components/common/Card';
import { EmptyState } from '@/components/common/EmptyState';

export default function NotFoundPage() {
  return (
    <Card>
      <EmptyState
        icon={Compass}
        title="Página no encontrada"
        description="La dirección que abriste no existe en la aplicación."
        action={
          <Link
            to="/"
            className="inline-flex h-10 items-center rounded-xl bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-500"
          >
            Ir al inicio
          </Link>
        }
      />
    </Card>
  );
}
