import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { MapContainer, Marker, Popup } from 'react-leaflet';
import { PublisherCluster } from './PublisherCluster';

// jsdom tidak menghitung tata letak, padahal Leaflet hanya memasang penanda di dalam ukuran peta.
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
});
afterEach(() => vi.restoreAllMocks());

const map = (points) => (
  <MapContainer center={[-2.5, 118]} zoom={4} maxZoom={18} zoomAnimation={false}>
    <PublisherCluster>
      {points.map(([name, ...position]) => <Marker key={name} position={position} title={name}><Popup>{name}</Popup></Marker>)}
    </PublisherCluster>
  </MapContainer>
);

describe('PublisherCluster', () => {
  it('menggabungkan penerbit berdekatan menjadi satu angka dan membiarkan yang jauh tetap penanda', async () => {
    const { container, rerender, unmount } = render(map([['Jakarta A', -6.2, 106.8], ['Jakarta B', -6.21, 106.81], ['Makassar', -5.1, 119.4]]));

    await waitFor(() => expect(container.querySelectorAll('.leaflet-marker-icon')).toHaveLength(2));
    const cluster = container.querySelector('.leaflet-marker-icon.bg-lpmq-green');
    expect(cluster).toHaveTextContent('2 penerbit berdekatan, pilih untuk memperbesar');
    expect(cluster).toHaveAttribute('tabindex', '0');
    expect(container.querySelector('.leaflet-marker-icon[title="Makassar"]')).toBeInTheDocument();

    rerender(map([['Jakarta A', -6.2, 106.8]]));
    await waitFor(() => expect(container.querySelectorAll('.leaflet-marker-icon')).toHaveLength(1));
    expect(container.querySelector('.leaflet-marker-icon[title="Jakarta A"]')).toBeInTheDocument();
    expect(() => unmount()).not.toThrow();
  });
});
