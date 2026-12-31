import { DivIcon, MarkerClusterGroup } from 'leaflet';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import { createElementObject, createLayerComponent, extendContext } from '@react-leaflet/core';

const clusterIcon = (cluster) => new DivIcon({
  html: `${cluster.getChildCount()}<span class="sr-only"> penerbit berdekatan, pilih untuk memperbesar</span>`,
  className: 'flex items-center justify-center rounded-full border-2 border-white bg-lpmq-green text-sm font-bold text-white shadow-md',
  iconSize: [40, 40],
});

// Penanda yang berdekatan digabung menjadi satu angka, sehingga peta tidak memasang ratusan gambar sekaligus.
export const PublisherCluster = createLayerComponent((_props, context) => {
  const group = new MarkerClusterGroup({ iconCreateFunction: clusterIcon, showCoverageOnHover: false, maxClusterRadius: 50 });
  return createElementObject(group, extendContext(context, { layerContainer: group }));
});
