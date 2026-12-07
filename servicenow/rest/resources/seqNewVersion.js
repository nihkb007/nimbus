// Nimbus REST resource: POST /v1/sequences/{id}/versions (Sequence new version). Nimbus Sequence Builder or Admin, checked in IntuneImagingBuilder.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('seqNewVersion', request, response);
})(request, response);
