import {
  BookOpen,
  Building2,
  CalendarClock,
  ClipboardList,
  Clock,
  Download,
  FileCheck2,
  FilePlus,
  FileSearch,
  FileText,
  HelpCircle,
  Landmark,
  Link as LinkIcon,
  LogIn,
  Mail,
  MapPin,
  Megaphone,
  Phone,
  Search,
  ShieldCheck,
  Target,
  UserPlus,
  Users,
} from 'lucide-react';

// Daftar ikon pintasan "Akses Menu Cepat". Kodenya sama persis dengan yang
// divalidasi backend (QUICK_LINK_ICONS di landing-page-quick-link.validator.js) —
// tambah di kedua tempat bila perlu ikon baru.
export const QUICK_LINK_ICONS = {
  LogIn: { label: 'Masuk', Icon: LogIn },
  UserPlus: { label: 'Daftar Pengguna', Icon: UserPlus },
  Users: { label: 'Kelompok Orang', Icon: Users },
  Clock: { label: 'Jam', Icon: Clock },
  CalendarClock: { label: 'Jadwal', Icon: CalendarClock },
  BookOpen: { label: 'Buku Terbuka', Icon: BookOpen },
  ShieldCheck: { label: 'Perisai Tercentang', Icon: ShieldCheck },
  FileSearch: { label: 'Berkas Dicari', Icon: FileSearch },
  FileCheck2: { label: 'Berkas Tercentang', Icon: FileCheck2 },
  FilePlus: { label: 'Berkas Baru', Icon: FilePlus },
  FileText: { label: 'Dokumen', Icon: FileText },
  ClipboardList: { label: 'Daftar Periksa', Icon: ClipboardList },
  Search: { label: 'Pencarian', Icon: Search },
  Download: { label: 'Unduh', Icon: Download },
  Building2: { label: 'Gedung', Icon: Building2 },
  Landmark: { label: 'Lembaga', Icon: Landmark },
  MapPin: { label: 'Lokasi', Icon: MapPin },
  Phone: { label: 'Telepon', Icon: Phone },
  Mail: { label: 'Surel', Icon: Mail },
  Megaphone: { label: 'Pengumuman', Icon: Megaphone },
  HelpCircle: { label: 'Bantuan', Icon: HelpCircle },
  Target: { label: 'Sasaran', Icon: Target },
  LinkIcon: { label: 'Tautan', Icon: LinkIcon },
};

export const QUICK_LINK_ICON_CODES = Object.keys(QUICK_LINK_ICONS);

export const DEFAULT_QUICK_LINK_ICON = 'LinkIcon';

// Ikon yang dihapus dari daftar tidak boleh membuat kartu gagal dirender.
export const quickLinkIcon = (code) =>
  QUICK_LINK_ICONS[code]?.Icon || QUICK_LINK_ICONS[DEFAULT_QUICK_LINK_ICON].Icon;
