// Nimbus REST resource: POST /v1/media/{id}/state (Media set state). Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('mediaState', request, response);
})(request, response);
