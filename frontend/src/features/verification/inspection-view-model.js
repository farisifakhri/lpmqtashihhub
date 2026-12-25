import { accessRoles, checkIsPemaraf } from '@/lib/roles';

export function getInspectionDraft(detail, definitions) {
  const snapshot = detail.latest_result_document?.content_snapshot;
  if (snapshot) {
    return {
      checklist: Array.isArray(snapshot.checklist) && snapshot.checklist.length === definitions.length
        ? definitions.map((def) => snapshot.checklist.find((item) => item.code === def.code)
          || { code: def.code, result: 'SESUAI', notes: '' })
        : null,
      decision: snapshot.decision,
      notes: snapshot.notes,
      letterText: snapshot.letter_text,
    };
  }
  return { checklist: null, decision: detail.assignment?.decision, notes: detail.assignment?.notes };
}

export function getInspectionViewModel(detail, currentUser, selectedFileId, checklist) {
  // These flags control presentation only; the API enforces roles and transitions.
  const assignment = detail?.assignment || {};
  const registration = detail?.registration || {};
  const publisher = registration.publisher || {};
  const physicalMaster = registration.physical_master_intake || {};
  const notaDinas = detail?.nota_dinas || {};
  const latestResultDoc = detail?.latest_result_document;
  const beritaAcaraDoc = detail?.berita_acara;

  const isLatestDocSigned = latestResultDoc?.status === 'SIGNED' || latestResultDoc?.status === 'SENT';
  const isBaSigned = !beritaAcaraDoc || beritaAcaraDoc.status === 'SIGNED' || beritaAcaraDoc.status === 'SENT';
  const isAllFullySigned = isLatestDocSigned && isBaSigned;

  const latestSignatory = latestResultDoc?.signatories?.find(s => s.signer_user_id === currentUser?.id);
  const canUserSignLatest = Boolean(
    ['APPROVED', 'SIGNING'].includes(latestResultDoc?.status) &&
    latestSignatory &&
    latestSignatory.status === 'PENDING'
  );

  const baSignatories = beritaAcaraDoc?.signatories || [];
  const baMySignatory = baSignatories.find(s => s.signer_user_id === currentUser?.id);
  const priorBaPending = baMySignatory
    ? baSignatories.find(s => s.sign_order < baMySignatory.sign_order && s.status !== 'SIGNED')
    : null;
  const canUserSignBa = Boolean(
    ['APPROVED', 'SIGNING'].includes(beritaAcaraDoc?.status) &&
    baMySignatory &&
    baMySignatory.status === 'PENDING' &&
    !priorBaPending
  );

  // Hasil sudah tampil di portal (SENT) tetapi email pemberitahuan gagal: tetap tawarkan kirim ulang email.
  const isEmailFailed = latestResultDoc?.status === 'EMAIL_FAILED'
    || latestResultDoc?.email_delivery_status === 'EMAIL_FAILED'
    || (latestResultDoc?.status === 'SENT' && Boolean(latestResultDoc?.dispatch_error));
  const isRevoked = assignment.status === 'REVOKED';
  const isAssigned = assignment.status === 'ASSIGNED';
  const isInProgress = assignment.status === 'IN_PROGRESS';
  const isCompletedOrSubmitted =
    assignment.status === 'COMPLETED' || latestResultDoc?.status === 'SUBMITTED';
  const activeRole = currentUser?.activeRole || currentUser?.role;
  const userRoles = accessRoles(Array.isArray(currentUser?.roles)
    ? currentUser.roles
    : (currentUser?.role ? [currentUser.role] : []), activeRole);
  const isPemaraf = checkIsPemaraf(currentUser);
  const isHead = activeRole === 'KEPALA_LPMQ' || (!isPemaraf && (userRoles.includes('KEPALA_LPMQ') || currentUser?.role === 'KEPALA_LPMQ'));
  const isVerifier = activeRole === 'VERIFIKATOR' || userRoles.includes('VERIFIKATOR') || currentUser?.role === 'VERIFIKATOR';
  const isAdmin = activeRole === 'SUPERADMIN' || userRoles.includes('SUPERADMIN') || userRoles.includes('ADMIN_INTERNAL');

  const parafInfo = detail?.paraf || { gate_active: false, complete: true, signers: [], required: 0 };
  const alreadyParafed = Boolean(parafInfo.signers?.some(s => s.id === currentUser?.id));
  const parafSatisfied = !parafInfo.gate_active || Boolean(parafInfo.complete);

  const isAssignedVerifier = isVerifier && (!assignment.verifier_id || assignment.verifier_id === currentUser?.id || assignment.verifier?.id === currentUser?.id);
  const canVerifierWork = isInProgress && isAssignedVerifier && !isRevoked;
  const isReadOnly = !canVerifierWork;

  const verifierSignedResult = latestResultDoc?.signatories?.some(sig => sig.status === 'SIGNED' && sig.signer_user_id === assignment.verifier?.id);
  const verifierSignedBa = !beritaAcaraDoc || beritaAcaraDoc.signatories?.some(sig => sig.status === 'SIGNED' && sig.signer_user_id === assignment.verifier?.id);
  const billingReady = latestResultDoc?.content_snapshot?.decision !== 'PASSED' || (
    Boolean(latestResultDoc?.content_snapshot?.billing_no)
    && registration.payment_records?.some(item => item.billing_no === latestResultDoc.content_snapshot.billing_no)
  );
  const approvalReady = Boolean(verifierSignedResult && verifierSignedBa && billingReady);
  // Paraf: hanya Pemaraf yang ditunjuk memaraf (sekali per orang) sebelum Kepala LPMQ dapat mengesahkan.
  const parafGate = Boolean(parafInfo.gate_active);
  const parafSigners = parafInfo.signers || [];
  const parafRequired = parafInfo.required || parafSigners.length || 1;
  const parafAssigned = parafInfo.assigned || null;
  const parafAssignedToMe = !parafAssigned || parafAssigned.includes(currentUser?.id);
  const awaitingApproval = latestResultDoc?.status === 'SUBMITTED' && registration.status === 'WAITING_VERIFICATION_APPROVAL';
  const canPemarafSign = isPemaraf && parafGate && !parafSatisfied && !alreadyParafed && parafAssignedToMe && awaitingApproval;
  const canHeadApprove = !isPemaraf && isHead && awaitingApproval && approvalReady && parafSatisfied;
  // Pengembalian draf tidak menunggu paraf (sama dengan server): jalan keluar bila Pemaraf yang ditunjuk nonaktif.
  const canHeadReturn = !isPemaraf && isHead && awaitingApproval;
  const parafStatus = parafGate && latestResultDoc?.status === 'SUBMITTED'
    ? { signers: parafSigners, required: parafRequired, complete: parafSatisfied, signedByMe: alreadyParafed, assignedToMe: parafAssignedToMe, isPemaraf }
    : null;
  const isSent = latestResultDoc?.status === 'SENT' || ['AWAITING_PAYMENT', 'PAYMENT_VERIFICATION', 'WAITING_DISTRIBUTOR_RECEIPT', 'WAITING_DISTRIBUTION', 'REVISION_REQUIRED', 'REJECTED'].includes(registration.status);
  const canVerifierSend = isAssignedVerifier && (registration.status === 'VERIFICATION_APPROVED' || ['APPROVED', 'SIGNING', 'SIGNED'].includes(latestResultDoc?.status)) && !isSent && !isEmailFailed;

  const latestPayment = registration.payment_records?.[0];
  const latestHandover = registration.physical_handovers?.[0];
  const isPaymentVerified = latestPayment?.status === 'VERIFIED';
  const canVerifierHandover =
    isAssignedVerifier &&
    ['PAYMENT_VERIFICATION', 'PHYSICAL_HANDOVER_CORRECTION_REQUIRED'].includes(registration.status) &&
    isPaymentVerified &&
    Boolean(registration.core_distributor_id) &&
    (!latestHandover || latestHandover.status === 'RETURNED');
  const isWaitingDistributor = registration.status === 'WAITING_DISTRIBUTOR_RECEIPT';
  const isHandoverReceived =
    latestHandover?.status === 'RECEIVED' ||
    ['WAITING_DISTRIBUTION', 'TASHIH_IN_PROGRESS', 'READY_FOR_STT', 'STT_ISSUED', 'COMPLETED'].includes(
      registration.status
    );

  const selectedFileObj = registration.manuscript_files?.find(f => f.id === selectedFileId) || registration.manuscript_files?.[0];

  const sesuaiCount = checklist.filter(c => c.result === 'SESUAI').length;
  const signatureChain = buildSignatureChain(latestResultDoc, parafGate ? parafInfo.pemaraf : null, baSignatories);
  const tidakSesuaiCount = checklist.filter(c => c.result === 'TIDAK_SESUAI').length;
  const tidakBerlakuCount = checklist.filter(c => c.result === 'TIDAK_BERLAKU').length;
  return {
    assignment, registration, publisher, physicalMaster, notaDinas,
    latestResultDoc, beritaAcaraDoc, isLatestDocSigned, isBaSigned, isAllFullySigned,
    latestSignatory, canUserSignLatest, baSignatories, baMySignatory, priorBaPending,
    canUserSignBa, isEmailFailed, isRevoked, isAssigned, isInProgress,
    isCompletedOrSubmitted, userRoles, isHead, isVerifier, isAdmin,
    isPemaraf, canPemarafSign, alreadyParafed, parafInfo, parafSatisfied,
    isAssignedVerifier, canVerifierWork, isReadOnly, canHeadApprove, canHeadReturn, approvalReady, isSent,
    parafStatus, signatureChain, canVerifierSend, latestPayment, latestHandover, isPaymentVerified, canVerifierHandover,
    isWaitingDistributor, isHandoverReceived, selectedFileObj, sesuaiCount, tidakSesuaiCount,
    tidakBerlakuCount,
  };
}

// Judul & keterangan kartu antrean draf yang menunggu persetujuan, mengikuti progres paraf.
export function approvalStageText(paraf, currentUser) {
  if (!paraf) {
    return {
      title: 'Draft Sedang Diperiksa Kepala LPMQ',
      body: 'Tidak ada tindakan yang diperlukan dari Verifikator saat ini. Draf sedang dalam proses penelaahan oleh Kepala LPMQ.',
    };
  }
  const signers = paraf.signers || [];
  const count = `${signers.length}/${paraf.required || 1}`;
  if (paraf.complete) {
    return { title: 'Menunggu Pengesahan Kepala LPMQ', body: `Seluruh Pemaraf yang ditunjuk sudah memaraf (${count}). Draf menunggu pengesahan Kepala LPMQ.` };
  }
  if (currentUser?.isPemaraf) {
    if (Array.isArray(paraf.assigned) && !paraf.assigned.includes(currentUser.id)) {
      return { title: `Menunggu Paraf Pemaraf (${count})`, body: 'Anda tidak ditunjuk sebagai Pemaraf untuk draf ini.' };
    }
    if (signers.some(signer => signer.id === currentUser.id)) {
      return { title: `Menunggu Pemaraf Lain (${count})`, body: 'Anda sudah membubuhkan paraf. Menunggu paraf Pemaraf lainnya sebelum diteruskan ke Kepala LPMQ.' };
    }
    return { title: `Menunggu Paraf Anda (${count})`, body: 'Buka detail draf untuk memeriksa dan membubuhkan paraf.' };
  }
  return { title: `Menunggu Paraf Pemaraf (${count})`, body: 'Draf diteruskan ke Kepala LPMQ setelah seluruh Pemaraf yang ditunjuk membubuhkan paraf.' };
}

// Nama dari snapshot "Nama (Jabatan)".
const snapshotName = (sig) => String(sig?.name_position_snapshot || '').replace(/\s*\([^)]*\)\s*$/, '') || sig?.signer?.name || null;

/**
 * Rantai tanda tangan sesuai data yang diajukan verifikator: Verifikator (urutan 1) -> Pemaraf yang ditunjuk
 * (bila ada) -> Kepala LPMQ (urutan 2). Tanpa surat hasil, memakai penandatangan Berita Acara.
 */
export function buildSignatureChain(resultDoc, pemaraf, baSignatories = []) {
  const sigs = resultDoc?.signatories?.length ? resultDoc.signatories : baSignatories;
  if (!sigs?.length) return [];
  const sorted = [...sigs].sort((a, b) => (a.sign_order || 0) - (b.sign_order || 0));
  const row = (sig, label, signedText, pendingText) => ({ id: sig.id, label, name: snapshotName(sig), status: sig.status, signed_at: sig.signed_at, signedText, pendingText });
  const verifier = sorted.find(sig => (sig.sign_order || 1) === 1);
  const head = sorted.find(sig => (sig.sign_order || 1) >= 2);
  return [
    // Verifikator tidak menandatangani surat; tahapnya adalah mengajukan hasil pemeriksaan.
    verifier && row(verifier, 'Verifikator', 'Diajukan', 'Belum diajukan'),
    ...(pemaraf || []).map(p => ({
      id: `paraf-${p.id}`, label: 'Pemaraf', name: p.name, status: p.signed_at ? 'SIGNED' : 'PENDING', signed_at: p.signed_at,
      signedText: 'Diparaf', pendingText: 'Menunggu paraf',
    })),
    head ? row(head, 'Kepala LPMQ', 'Disahkan', 'Menunggu pengesahan') : { id: 'head-pending', label: 'Kepala LPMQ', name: null, status: 'PENDING', pendingText: 'Menunggu pengesahan' },
  ].filter(Boolean);
}
