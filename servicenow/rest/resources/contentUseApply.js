// Nimbus REST resource: POST /v1/content/items/{id}/use (Use in Sequences: a new version of each ticked task sequence with this file, submitted for approval; never approved here). Nimbus Sequence Builder or Admin, checked in IntuneImagingContent.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('contentUseApply', request, response);
})(request, response);
