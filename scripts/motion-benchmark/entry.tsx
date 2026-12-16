import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Segmented } from '@/components/ui/segmented';
import '@/styles/app.css';

function Benchmark() {
  const [value, setValue] = useState('one');
  return (
    <div style={{ padding: 30 }}>
      <Segmented value={value} onChange={setValue} options={[
        { value: 'one', label: 'Alle' },
        { value: 'two', label: 'Kommende opgaver' },
        { value: 'three', label: 'Afleveret' },
      ]} />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Benchmark />);
