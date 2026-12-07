// Nimbus: Windows catalog check, daily. Adds Microsoft's new Windows builds as New; never approves anything.
new IntuneImagingContent().syncWindowsCatalog('schedule');
// From the day after Patch Tuesday: ask Nimbus Server once for an updated image of each release in use.
try { new IntuneImagingServer().monthlyImages(); } catch (e) { gs.warn('Nimbus monthly Windows images: ' + (e && e.message ? e.message : 'failed')); }
