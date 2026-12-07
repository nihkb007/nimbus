// Nimbus REST resource: POST /v1/sequences (Sequence create). Nimbus Sequence Builder or Admin, checked in IntuneImagingBuilder.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('seqCreate', request, response);
})(request, response);
