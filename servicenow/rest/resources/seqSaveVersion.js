// Nimbus REST resource: POST /v1/versions/{id} (Version save). Nimbus Sequence Builder or Admin, checked in IntuneImagingBuilder.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('seqSaveVersion', request, response);
})(request, response);
