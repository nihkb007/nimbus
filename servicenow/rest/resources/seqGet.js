// Nimbus REST resource: GET /v1/sequences/{id} (Sequence get). Nimbus Sequence Builder or Admin, checked in IntuneImagingBuilder.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('seqGet', request, response);
})(request, response);
