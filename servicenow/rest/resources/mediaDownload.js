// Nimbus REST resource: POST /v1/media/{id}/download (Media download link). Signed-in Nimbus Technician, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('mediaDownload', request, response);
})(request, response);
