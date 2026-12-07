// Nimbus REST resource: GET /v1/sequences (Sequence list). Nimbus Sequence Builder or Admin, checked in IntuneImagingBuilder.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('seqList', request, response);
})(request, response);
