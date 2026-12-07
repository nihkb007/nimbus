// Nimbus REST resource: POST /v1/versions/{id}/state (Version state). Nimbus Sequence Builder or Admin, checked in IntuneImagingBuilder.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('seqVersionState', request, response);
})(request, response);
