// Nimbus REST resource: POST /v1/sequences/{id} (Sequence update). Nimbus Sequence Builder or Admin, checked in IntuneImagingBuilder.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('seqUpdate', request, response);
})(request, response);
